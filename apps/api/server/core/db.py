"""Hyperdrive + pg8000 access for the Cloudflare Python Worker.

The Worker runs on Cloudflare's Python Workers runtime (Pyodide), which cannot
use CPython native extensions. ``asyncpg`` is not packaged for Pyodide (no
wasm32/emscripten wheel), so the Worker path uses ``pg8000``, a pure-Python
Postgres driver, through Cloudflare Hyperdrive for connection pooling. The
official Hyperdrive docs list pg8000 as a supported driver for Python Workers.

Local development (``uvicorn``/``pywrangler dev`` against a local Supabase)
uses the same pg8000 driver but a direct ``TEAMMATE_DATABASE_URL`` because a
local process has no Hyperdrive binding. The two paths differ only in where the
connection comes from, not in the SQL or the driver.

RLS: each request steps into the ``authenticated`` role and sets
``request.jwt.claim.sub`` to the caller, so Supabase policies (keyed off
``auth.uid()``) gate every query. A direct ``authenticated`` connection is
impossible (that role is not login-capable) and connecting as the postgres
role bypasses RLS. On the Worker path the connection is closed after the
request. On the local direct path a warm connection is borrowed from a small
pool and its role/claims are cleared before every request, so no principal
leaks to the next request.

pg8000 is synchronous and the Worker event loop must not block on it, so every
call runs on a worker thread under a per-connection ``asyncio.Lock``. Each
request owns its own connection, so separate requests do not serialize on each
other while statements on one connection still run in order.

asyncpg-style ``$1`` placeholders and dict rows are preserved so the routers
need no SQL changes. pg8000 errors are surfaced as DataError /
InsufficientPrivilegeError / PostgresError aliases to keep the routers'
existing handlers valid.
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import re
import ssl
from collections.abc import AsyncIterator, Iterable
from typing import Any, NoReturn, Protocol

import pg8000
from fastapi import Request

from .config import get_settings

# asyncpg positional placeholders ($1, $2, ...) are used verbatim; pg8000 is
# switched to numeric paramstyle so they bind by number, like asyncpg.


def _dicts(description: Any, rows: Iterable[tuple]) -> list[dict[str, Any]]:
    cols = [d[0] for d in description] if description else []
    return [dict(zip(cols, row, strict=True)) for row in rows]


_WRITE_KEYWORDS = {"INSERT", "UPDATE", "DELETE"}


def _is_write(query: str) -> bool:
    """True if the statement is a write, including one behind a leading WITH.

    A top-level ``WITH ... UPDATE/INSERT/DELETE`` (and data-modifying CTEs) is
    a write even though the first keyword is ``WITH``; missing this would mark
    the connection as a read and roll it back instead of committing.
    """
    stripped = query.lstrip()
    if not stripped:
        return False
    # Walk past a leading WITH and any CTE definitions (name AS (...)) to the
    # main statement keyword, tracking balanced parentheses so we stop at the
    # main statement rather than inside a CTE body.
    kw = stripped
    if kw.split(None, 1)[0].upper() == "WITH":
        is_write, kw = _skip_with_ctes(stripped)
        if is_write:
            # A data-modifying CTE (INSERT/UPDATE/DELETE inside WITH) writes.
            return True
    first = kw.split(None, 1)[0].upper() if kw.split() else ""
    return first in _WRITE_KEYWORDS


def _skip_with_ctes(query: str) -> tuple[bool, str]:
    """Skip a leading WITH and its CTE list.

    Returns (contains_data_modifying_cte, remainder) where remainder starts at
    the main statement. A data-modifying CTE (body beginning with INSERT/
    UPDATE/DELETE) makes the whole statement a write.
    """
    rest = query.strip()
    if not rest.upper().startswith("WITH"):
        return False, query
    rest = rest[4:]  # drop WITH
    # Skip CTE definitions: [RECURSIVE ]name [(cols)] AS ( ... ), repeatedly.
    while True:
        rest = rest.lstrip()
        if rest.upper().startswith("RECURSIVE"):
            rest = rest[9:].lstrip()
        # optional CTE name (and column list)
        m = re.match(r"([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\([^)]*\))?\s*AS\s*", rest, re.IGNORECASE)
        if not m:
            # Not a CTE definition; the remainder is the main statement.
            return False, rest
        rest = rest[m.end() :]
        # Skip the balanced parenthesized body, checking if it modifies data.
        if not rest.startswith("("):
            return False, rest
        depth = 0
        i = 0
        body_start = i
        while i < len(rest):
            if rest[i] == "(":
                depth += 1
            elif rest[i] == ")":
                depth -= 1
                if depth == 0:
                    i += 1
                    break
            i += 1
        body = rest[body_start + 1 : i - 1]
        modifies = bool(body.split(None, 1)) and body.split(None, 1)[0].upper() in _WRITE_KEYWORDS
        rest = rest[i:]
        rest = rest.lstrip()
        if rest.startswith(","):
            rest = rest[1:].lstrip()
            continue
        return modifies, rest


# --- pg8000 error aliases, mirroring the asyncpg names the routers catch ---


class DataError(pg8000.DatabaseError):
    """Malformed input (e.g. bad uuid); treated as not-found by routers."""


class InsufficientPrivilegeError(pg8000.DatabaseError):
    """RLS or permission denied (SQLSTATE 42501)."""


class ForeignKeyViolationError(pg8000.DatabaseError):
    """Foreign key violated (SQLSTATE 23503); routers map to 404."""


class UniqueViolationError(pg8000.DatabaseError):
    """Unique constraint violated (SQLSTATE 23505); routers map to 409."""


class PostgresError(pg8000.DatabaseError):
    """Any other server error; routers map it to a 400."""


class LastOwnerViolationError(PostgresError):
    """Last-owner invariant violated (SQLSTATE 23514); mapped to 409."""


# SQLSTATE -> alias. 42501/42502 are privilege denials (RLS / role grants);
# 22P02/22001 are malformed input (bad uuid / truncation) -> DataError.
# 23514 is the membership trigger's last-owner invariant.
_PGERROR_ALIASES: dict[str, type[BaseException]] = {
    "22P02": DataError,
    "22001": DataError,
    "23503": ForeignKeyViolationError,
    "23505": UniqueViolationError,
    "23514": LastOwnerViolationError,
    "42501": InsufficientPrivilegeError,
    "42502": InsufficientPrivilegeError,
}


def _pgcode(exc: BaseException) -> str | None:
    """Extract the SQLSTATE from a pg8000 error.

    pg8000 packs the diagnostic dict (with the SQLSTATE under 'C') into
    args[0]; it does not expose a dedicated sqlstate/pgcode attribute.
    """
    if isinstance(exc, BaseException) and exc.args:
        first = exc.args[0]
        if isinstance(first, dict):
            raw = first.get("C") or first.get("code")
            if isinstance(raw, str):
                return raw
    code = getattr(exc, "sqlstate", None) or getattr(exc, "pgcode", None)
    return code if isinstance(code, str) else None


def _translate_error(exc: BaseException) -> NoReturn:
    """Re-raise a pg8000 error as the matching router-facing alias."""
    if not isinstance(exc, pg8000.DatabaseError):
        raise exc
    code = _pgcode(exc)
    alias = _PGERROR_ALIASES.get(code) if code is not None else None
    if alias is not None:
        raise alias(str(exc)) from exc
    raise PostgresError(str(exc)) from exc


class _Conn:
    """Async facade over one synchronous pg8000 connection.

    Preserves the asyncpg call shape the routers use: ``fetch`` (list of dicts),
    ``fetchrow`` (dict or None), ``fetchval`` (scalar), and ``execute``
    (asyncpg-style status string such as ``"DELETE 0"``).
    """

    def __init__(self, conn: pg8000.Connection) -> None:
        self._conn = conn
        self._lock = asyncio.Lock()
        self._has_writes = False

    async def fetch(self, query: str, *args: Any) -> list[dict[str, Any]]:
        if _is_write(query):
            self._has_writes = True
        async with self._lock:
            try:
                return await asyncio.to_thread(self._fetch, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def fetchrow(self, query: str, *args: Any) -> dict[str, Any] | None:
        if _is_write(query):
            self._has_writes = True
        async with self._lock:
            try:
                return await asyncio.to_thread(self._fetchrow, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def fetchval(self, query: str, *args: Any) -> Any:
        """Return the first column of the first row, or None (asyncpg.fetchval)."""
        if _is_write(query):
            self._has_writes = True
        async with self._lock:
            try:
                return await asyncio.to_thread(self._fetchval, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def execute(self, query: str, *args: Any) -> str:
        if _is_write(query):
            self._has_writes = True
        async with self._lock:
            try:
                return await asyncio.to_thread(self._execute, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    @property
    def has_writes(self) -> bool:
        """True when this connection executed an INSERT/UPDATE/DELETE."""
        return self._has_writes

    def reset_writes(self) -> None:
        """Forget write tracking for a fresh request on a pooled connection."""
        self._has_writes = False

    async def commit(self) -> None:
        """Commit the connection's current transaction."""
        async with self._lock:
            await asyncio.to_thread(self._conn.commit)
            self._has_writes = False

    async def rollback(self) -> None:
        """Roll back the connection's current transaction."""
        async with self._lock:
            await asyncio.to_thread(self._conn.rollback)
            self._has_writes = False

    async def close(self) -> None:
        """Close the underlying pg8000 connection."""
        async with self._lock:
            self._conn.close()

    def _fetch(self, query: str, args: tuple) -> list[dict[str, Any]]:
        cur = self._conn.cursor()
        try:
            cur.execute(query, list(args))
            return _dicts(cur.description, cur.fetchall())
        finally:
            cur.close()

    def _fetchrow(self, query: str, args: tuple) -> dict[str, Any] | None:
        cur = self._conn.cursor()
        try:
            cur.execute(query, list(args))
            row = cur.fetchone()
            if row is None:
                return None
            return dict(zip([d[0] for d in cur.description], row, strict=True))
        finally:
            cur.close()

    def _fetchval(self, query: str, args: tuple) -> Any:
        cur = self._conn.cursor()
        try:
            cur.execute(query, list(args))
            row = cur.fetchone()
            return row[0] if row else None
        finally:
            cur.close()

    def _execute(self, query: str, args: tuple) -> str:
        cur = self._conn.cursor()
        try:
            cur.execute(query, list(args))
            rowcount = cur.rowcount or 0
            head = query.lstrip().split(maxsplit=1)[0].upper() if query.split() else ""
            if head == "DELETE":
                return f"DELETE {rowcount}"
            if head == "INSERT":
                return f"INSERT {rowcount}"
            if head == "UPDATE":
                return f"UPDATE {rowcount}"
            return f"OK {rowcount}"
        finally:
            cur.close()


async def _connect(request: Request) -> pg8000.Connection:
    settings = get_settings()
    env = request.scope.get("env")
    hyperdrive = getattr(env, "HYPERDRIVE", None) if env is not None else None
    if hyperdrive is not None:
        # Cloudflare Hyperdrive supplies pooled connection parameters. The
        # handshake is synchronous pg8000 I/O, so run it off the event loop.
        conn = await asyncio.to_thread(
            pg8000.connect,
            user=hyperdrive.user,
            host=hyperdrive.host,
            port=int(hyperdrive.port),
            database=hyperdrive.database,
            password=hyperdrive.password,
        )
        _use_numeric(conn)
        return conn
    # Local/dev: direct connection (no Hyperdrive binding).
    if not settings.database_url:
        raise RuntimeError("database is not configured (no HYPERDRIVE, no TEAMMATE_DATABASE_URL)")
    return await asyncio.to_thread(_parse_direct_url, settings.database_url)


def _use_numeric(conn: pg8000.Connection) -> None:
    """Use pg8000's numeric paramstyle ($1, $2, ...) so placeholders bind by
    number, matching asyncpg. The routers' SQL is left unchanged."""
    pg8000.paramstyle = "numeric"


def _build_ssl_context(verify: bool) -> ssl.SSLContext | None:
    """Return a TLS context, or None when TLS should be disabled.

    verify=True enables certificate + hostname verification (sslmode=require
    semantics). verify=False is an explicit opt-out for local/self-signed dev.
    """
    if not verify:
        return None
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.verify_mode = ssl.CERT_REQUIRED
    ctx.check_hostname = True
    return ctx


def _parse_direct_url(url: str) -> pg8000.Connection:
    from urllib.parse import unquote, urlparse

    p = urlparse(url)
    host = p.hostname or "127.0.0.1"
    # O5: enforce TLS with certificate verification for remote hosts by default;
    # an explicit ?sslmode=disable opts out, and loopback stays plain for local
    # dev. pg8000 takes an ssl_context (it has no sslmode kwarg).
    from urllib.parse import parse_qs

    sslmode = (parse_qs(p.query).get("sslmode") or [""])[0].lower()
    loopback = host in ("localhost", "127.0.0.1", "::1") or host.startswith("127.")
    if sslmode == "disable":
        verify = False
    elif sslmode in ("require", "verify-ca", "verify-full") or not loopback:
        verify = True
    else:
        verify = False
    kwargs = dict(
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        host=host,
        port=p.port or 5432,
        database=(p.path or "/postgres").lstrip("/") or "postgres",
    )
    ctx = _build_ssl_context(verify)
    if ctx is not None:
        kwargs["ssl_context"] = ctx
    return pg8000.connect(**kwargs)


def open_conn(url: str, *, autocommit: bool = False) -> _Conn:
    """Open a direct (non-Hyperdrive) connection, for local dev/tests."""
    conn = _parse_direct_url(url)
    conn.autocommit = autocommit
    _use_numeric(conn)
    return _Conn(conn)


_direct_pool: asyncio.Queue[_Conn] | None = None
_pool_lock = asyncio.Lock()
# Per-worker direct-pool size. Keep workers * _POOL_SIZE below Postgres'
# max_connections (100 here), so the default stays safe for a few worker
# processes; lower TEAMMATE_DB_POOL_SIZE if you run more workers.
_POOL_SIZE = max(1, int(os.getenv("TEAMMATE_DB_POOL_SIZE", "24")))

# Caps simultaneous open connections per worker (not just idle retention).
# Without it, _acquire_direct opened a new connection whenever the idle queue
# was empty, so a burst could open up to N connections and approach
# Postgres max_connections (100) across workers. Waiting for a slot keeps
# simultaneous connections <= _POOL_SIZE; bursts queue briefly instead.
_connection_slots: asyncio.Semaphore | None = None


def _get_connection_slots() -> asyncio.Semaphore:
    global _connection_slots
    if _connection_slots is None:
        _connection_slots = asyncio.Semaphore(_POOL_SIZE)
    return _connection_slots


def _connect_direct() -> pg8000.Connection:
    settings = get_settings()
    if not settings.database_url:
        raise RuntimeError("database is not configured (no TEAMMATE_DATABASE_URL)")
    return _parse_direct_url(settings.database_url)


async def _get_direct_pool() -> asyncio.Queue[_Conn]:
    """Lazily create the pool of warm direct connections for the local path."""
    global _direct_pool
    async with _pool_lock:
        if _direct_pool is None:
            raw = await asyncio.gather(
                *(asyncio.to_thread(_connect_direct) for _ in range(_POOL_SIZE)),
                return_exceptions=True,
            )
            queue: asyncio.Queue[_Conn] = asyncio.Queue()
            error: BaseException | None = None
            for item in raw:
                if isinstance(item, BaseException):
                    if error is None:
                        error = item
                else:
                    queue.put_nowait(_Conn(item))
            if error is not None:
                while not queue.empty():
                    with contextlib.suppress(Exception):
                        await queue.get_nowait().close()
                raise error
            _direct_pool = queue
        return _direct_pool


async def _acquire_direct() -> _Conn:
    """Take a warm connection, or open one if the pool is exhausted.

    The session is reset before handoff. A pooled connection whose reset fails
    is closed and replaced with a fresh one, so a stale role/claim can never
    reach the next request.
    """
    slots = _get_connection_slots()
    await slots.acquire()
    try:
        queue = await _get_direct_pool()
        try:
            conn = queue.get_nowait()
        except asyncio.QueueEmpty:
            conn = _Conn(await asyncio.to_thread(_connect_direct))
        try:
            await reset_connection(conn)
        except Exception:
            with contextlib.suppress(Exception):
                await conn.close()
            conn = _Conn(await asyncio.to_thread(_connect_direct))
        conn.reset_writes()
        return conn
    except BaseException:
        # Failed before producing a usable connection: give the slot back.
        slots.release()
        raise


async def _release_direct(conn: _Conn) -> None:
    """Return a clean connection to the pool, or close it if the pool is full."""
    pool = _direct_pool
    try:
        if pool is not None and pool.qsize() < _POOL_SIZE:
            pool.put_nowait(conn)
        else:
            with contextlib.suppress(Exception):
                await conn.close()
    finally:
        _get_connection_slots().release()


async def get_db(request: Request) -> AsyncIterator[_Conn]:
    """Yield a connection with the caller's role/claim applied.

    The local/direct path borrows a warm connection from a small pool and resets
    its session per request, avoiding a ~40ms Postgres handshake per call. The
    Cloudflare Worker path (Hyperdrive) still opens per request because the
    platform pools underneath.

    Commits the request's writes before returning so they persist; rolls back on
    exception. The direct path always ends the transaction (commit for writes,
    rollback for reads) so pooled connections never sit idle in transaction, and
    resets the session before the next handoff. A connection whose rollback
    fails is closed instead of returned to the pool.
    """
    env = request.scope.get("env")
    hyperdrive = getattr(env, "HYPERDRIVE", None) if env is not None else None
    if hyperdrive is not None:
        conn = _Conn(await _connect(request))
        try:
            yield conn
            if conn.has_writes:
                await conn.commit()
        except BaseException:
            with contextlib.suppress(Exception):
                await conn.rollback()
            raise
        finally:
            await conn.close()
        return
    conn = await _acquire_direct()
    healthy = True
    try:
        yield conn
        if conn.has_writes:
            await conn.commit()
        else:
            await conn.rollback()
    except BaseException:
        try:
            await conn.rollback()
        except BaseException:
            healthy = False
        raise
    finally:
        if healthy:
            await _release_direct(conn)
        else:
            with contextlib.suppress(Exception):
                await conn.close()


class _Executable(Protocol):
    """The slice of a connection that set_user/reset_connection need."""

    async def execute(self, query: str, *args: Any, **kwargs: Any) -> Any: ...


async def set_user(conn: _Executable, user_id: str) -> None:
    """Step into the authenticated role with the caller's subject claim.

    Must run before any RLS-gated query. Session scope (``false``) so the
    setting survives across the statements of one request; the session is
    reset before a pooled connection is reused, and Worker connections are
    closed after the request.
    """
    # Set both the singular and the full-claim forms of the JWT subject so
    # `auth.uid()` and policies that read `request.jwt.claims` agree. Some
    # Supabase setups resolve `auth.uid()` from the JSON `claims` GUC rather
    # than `request.jwt.claim.sub`; setting only the singular form can leave
    # an INSERT policy like `created_by = auth.uid()` evaluating against a
    # different/empty value under RLS.
    await conn.execute(
        "SELECT set_config('role', 'authenticated', false),"
        " set_config('request.jwt.claim.sub', $1, false),"
        " set_config('request.jwt.claims', jsonb_build_object('sub', $1,"
        " 'role', 'authenticated')::text, false)",
        user_id,
    )


async def reset_connection(conn: _Executable) -> None:
    """Clear the role/claim in one atomic statement.

    Raises on failure so the pool can discard the connection instead of
    handing a previous principal's session to the next request.
    """
    await conn.execute(
        "SELECT set_config('role', NULL, false),"
        " set_config('request.jwt.claim.sub', NULL, false),"
        " set_config('request.jwt.claims', NULL, false)"
    )


async def ping_db(request: Request) -> None:
    """Open a probe connection and run SELECT 1; raise on failure.

    Used by the health endpoint so it exercises the same connection path
    (Hyperdrive on Worker, direct URL locally) as real requests.
    """
    conn = _Conn(await _connect(request))
    try:
        await conn.execute("SELECT 1")
    finally:
        await conn.close()


async def close_db_pool() -> None:
    """Close and drain the direct pool on shutdown."""
    global _direct_pool
    async with _pool_lock:
        if _direct_pool is None:
            return
        while not _direct_pool.empty():
            conn = await _direct_pool.get()
            with contextlib.suppress(Exception):
                await conn.close()
        _direct_pool = None


Conn = _Conn


async def fetch_row_optional(
    conn: Conn,
    query: str,
    *args: Any,
) -> dict[str, Any] | None:
    """Fetch a single row, or ``None`` when the input is malformed.

    ``DataError`` covers SQLSTATE 22P02/22001 (bad uuid / truncation), which
    routers treat as "not found". Centralizing the catch here keeps the
    per-id lookup helpers in the routers free of a repeated try/except while
    preserving that exact mapping. Write paths that need a different status
    (400/409) must keep their own handlers and should not use this helper.
    """
    try:
        return await conn.fetchrow(query, *args)
    except DataError:
        return None


__all__ = [
    "Conn",
    "DataError",
    "ForeignKeyViolationError",
    "InsufficientPrivilegeError",
    "PostgresError",
    "UniqueViolationError",
    "close_db_pool",
    "fetch_row_optional",
    "get_db",
    "open_conn",
    "ping_db",
    "reset_connection",
    "set_user",
]
