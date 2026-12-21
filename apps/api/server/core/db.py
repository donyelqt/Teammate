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
role bypasses RLS. The connection is per-request and closed afterwards, so no
principal leaks to the next request.

pg8000 is synchronous and the Worker event loop must not block on it, so every
call runs on a worker thread under an ``asyncio.Lock`` (serialized), matching
Cloudflare's guidance that synchronous socket operations must not run
concurrently on the event loop.

asyncpg-style ``$1`` placeholders and dict rows are preserved so the routers
need no SQL changes. pg8000 errors are surfaced as DataError /
InsufficientPrivilegeError / PostgresError aliases to keep the routers'
existing handlers valid.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator, Iterable
from typing import Any, NoReturn, Protocol

import pg8000
from fastapi import Request

from .config import get_settings

# One lock serializes all database work per worker. pg8000 is synchronous, so
# the lock prevents concurrent socket use from interleaving on the event loop.
_db_lock = asyncio.Lock()

# asyncpg positional placeholders ($1, $2, ...) are used verbatim; pg8000 is
# switched to numeric paramstyle so they bind by number, like asyncpg.


def _dicts(description: Any, rows: Iterable[tuple]) -> list[dict[str, Any]]:
    cols = [d[0] for d in description] if description else []
    return [dict(zip(cols, row, strict=True)) for row in rows]


# --- pg8000 error aliases, mirroring the asyncpg names the routers catch ---


class DataError(pg8000.DatabaseError):
    """Malformed input (e.g. bad uuid); treated as not-found by routers."""


class InsufficientPrivilegeError(pg8000.DatabaseError):
    """RLS or permission denied (SQLSTATE 42501)."""


class PostgresError(pg8000.DatabaseError):
    """Any other server error; routers map it to a 400."""


# SQLSTATE -> alias. 42501/42502 are privilege denials (RLS / role grants);
# 22P02/22001 are malformed input (bad uuid / truncation) -> DataError.
_PGERROR_ALIASES: dict[str, type[BaseException]] = {
    "22P02": DataError,
    "22001": DataError,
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

    async def fetch(self, query: str, *args: Any) -> list[dict[str, Any]]:
        async with _db_lock:
            try:
                return await asyncio.to_thread(self._fetch, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def fetchrow(self, query: str, *args: Any) -> dict[str, Any] | None:
        async with _db_lock:
            try:
                return await asyncio.to_thread(self._fetchrow, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def fetchval(self, query: str, *args: Any) -> Any:
        """Return the first column of the first row, or None (asyncpg.fetchval)."""
        async with _db_lock:
            try:
                return await asyncio.to_thread(self._fetchval, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def execute(self, query: str, *args: Any) -> str:
        async with _db_lock:
            try:
                return await asyncio.to_thread(self._execute, query, args)
            except pg8000.DatabaseError as exc:
                _translate_error(exc)

    async def commit(self) -> None:
        """Commit the connection's current transaction."""
        await asyncio.to_thread(self._conn.commit)

    async def rollback(self) -> None:
        """Roll back the connection's current transaction."""
        await asyncio.to_thread(self._conn.rollback)

    async def close(self) -> None:
        """Close the underlying pg8000 connection."""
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
        # Cloudflare Hyperdrive supplies pooled connection parameters.
        conn = pg8000.connect(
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
    return _parse_direct_url(settings.database_url)


def _use_numeric(conn: pg8000.Connection) -> None:
    """Use pg8000's numeric paramstyle ($1, $2, ...) so placeholders bind by
    number, matching asyncpg. The routers' SQL is left unchanged."""
    pg8000.paramstyle = "numeric"


def _parse_direct_url(url: str) -> pg8000.Connection:
    from urllib.parse import unquote, urlparse

    p = urlparse(url)
    return pg8000.connect(
        user=unquote(p.username or ""),
        password=unquote(p.password or ""),
        host=p.hostname or "127.0.0.1",
        port=p.port or 5432,
        database=(p.path or "/postgres").lstrip("/") or "postgres",
    )


def open_conn(url: str, *, autocommit: bool = False) -> _Conn:
    """Open a direct (non-Hyperdrive) connection, for local dev/tests."""
    conn = _parse_direct_url(url)
    conn.autocommit = autocommit
    _use_numeric(conn)
    return _Conn(conn)


async def get_db(request: Request) -> AsyncIterator[_Conn]:
    """Yield a per-request connection with the caller's role/claim applied.

    Commits the request's writes before closing so they persist; rolls back on
    exception. Without this, a per-request transaction is discarded on close
    and every write appears to succeed (RETURNING) but is not persisted.
    """
    conn = _Conn(await _connect(request))
    try:
        yield conn
        await conn.commit()
    except Exception:
        with contextlib.suppress(Exception):
            await conn.rollback()
        raise
    finally:
        try:
            await reset_connection(conn)
        finally:
            await conn.close()


class _Executable(Protocol):
    """The slice of a connection that set_user/reset_connection need."""

    async def execute(self, query: str, *args: Any, **kwargs: Any) -> Any: ...


async def set_user(conn: _Executable, user_id: str) -> None:
    """Step into the authenticated role with the caller's subject claim.

    Must run before any RLS-gated query. Session scope (``false``) so the
    setting survives for the connection's lifetime; the connection is closed
    per request, so nothing leaks to the next request.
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
    """Clear the role/claim before closing. Best-effort; errors are swallowed
    because the connection is closed immediately after anyway."""
    with contextlib.suppress(Exception):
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
    """No shared pool to close; connections are per-request."""
    return None


Conn = _Conn

__all__ = [
    "Conn",
    "DataError",
    "InsufficientPrivilegeError",
    "PostgresError",
    "close_db_pool",
    "get_db",
    "open_conn",
    "ping_db",
    "reset_connection",
    "set_user",
]
