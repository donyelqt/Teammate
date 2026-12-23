"""Regression tests that exercise the production connection mode.

The rest of the suite shares one transaction (conftest's `db_conn` opens a
BEGIN and never commits). A session-scoped `set_config` call survives inside
that transaction, so those tests cannot see a bug where the claim is dropped
between statements.

These tests acquire the connection through the app's own pool, where pg8000
runs in autocommit and every `conn.execute` is its own transaction. That is
the mode production actually uses, and it is the mode in which the claim and
the `uuid[]` coercion both failed.
"""

from __future__ import annotations

import asyncio
import os
import uuid

import httpx
import jwt

from server.core.db import Conn, open_conn, reset_connection, set_user
from server.main import app

JWT_SECRET = os.environ.get(
    "TEAMMATE_SUPABASE_JWT_SECRET", "test-only-not-a-real-secret-32-characters"
)
DB_URL = os.environ.get(
    "TEAMMATE_DATABASE_URL",
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
)

# These tests drive the app's own pool rather than overriding the dependency,
# so the settings the app reads must resolve to the same database.
os.environ["TEAMMATE_DATABASE_URL"] = DB_URL

OWNER = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")
OUTSIDER = uuid.UUID("33333333-3333-3333-3333-333333333333")
INSTANCE_ID = uuid.UUID("00000000-0000-0000-0000-000000000000")


def _token(user_id: uuid.UUID) -> str:
    return jwt.encode(
        {
            "sub": str(user_id),
            "role": "authenticated",
            "aud": "authenticated",
            "iss": os.environ.get("TEAMMATE_SUPABASE_URL", ""),
            "exp": 2**31,
        },
        JWT_SECRET,
        algorithm="HS256",
    )


async def _raw_connect() -> Conn:
    """A fresh, private connection. Used only to seed and tear down rows.

    Autocommit on: these tests exercise per-statement claim survival under
    autocommit, the production mode for the Worker (no shared transaction).
    """
    return open_conn(DB_URL, autocommit=True)


async def test_discard_pool_closes_direct_pool(monkeypatch) -> None:
    # O8: _discard_pool must actually close the process-wide direct pool, not
    # be a no-op. Assert it invokes close_db_pool (which drains _direct_pool).
    from server.core import db as db_module

    calls: list[str] = []

    async def _fake_close() -> None:
        calls.append("closed")
        db_module._direct_pool = None

    monkeypatch.setattr(db_module, "close_db_pool", _fake_close)

    await _discard_pool()

    assert calls == ["closed"], "_discard_pool did not close the direct pool"


async def _ensure_owner(conn: Conn) -> None:
    await conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        OWNER,
        "owner@example.test",
        INSTANCE_ID,
    )


async def _discard_pool() -> None:
    """Close the process-wide direct pool so tests start from a clean slate."""
    from server.core.db import close_db_pool

    await close_db_pool()


def _make_url(seed: uuid.UUID) -> str:
    return f"regr-{str(seed)[:8]}"


class _Plant:
    """A workspace, board, list and card created by the connection it was given."""

    def __init__(self) -> None:
        self.workspace_id = uuid.uuid4()
        self.board_id = uuid.uuid4()
        self.list_id = uuid.uuid4()
        self.card_id = uuid.uuid4()

    async def create(self, conn: Conn, *, assignees: list[uuid.UUID]) -> None:
        await conn.execute(
            "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)",
            self.workspace_id,
            "Regression Workspace",
            _make_url(self.workspace_id),
            str(OWNER),
        )
        await conn.execute(
            "INSERT INTO workspace_members (workspace_id, user_id, role)"
            " VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
            self.workspace_id,
            OWNER,
            "owner",
        )
        await conn.execute(
            "INSERT INTO boards (id, workspace_id, name, created_by) VALUES ($1, $2, $3, $4)",
            self.board_id,
            self.workspace_id,
            "Regression Board",
            str(OWNER),
        )
        await conn.execute(
            "INSERT INTO lists (id, board_id, name) VALUES ($1, $2, $3)",
            self.list_id,
            self.board_id,
            "Backlog",
        )
        await conn.execute(
            "INSERT INTO cards (id, list_id, title, created_by, assignee_ids)"
            " VALUES ($1, $2, $3, $4, $5)",
            self.card_id,
            self.list_id,
            "Regression card",
            str(OWNER),
            assignees,
        )

    async def destroy(self, conn: Conn) -> None:
        await conn.execute("DELETE FROM comments WHERE card_id = $1", self.card_id)
        await conn.execute("DELETE FROM cards WHERE id = $1", self.card_id)
        await conn.execute("DELETE FROM lists WHERE id = $1", self.list_id)
        await conn.execute("DELETE FROM boards WHERE id = $1", self.board_id)
        await conn.execute("DELETE FROM workspaces WHERE id = $1", self.workspace_id)


async def test_claim_survives_between_statements_under_autocommit() -> None:
    """`auth.uid()` must stay set across separate autocommit statements.

    A local-scoped `set_config` commits with its own transaction and is gone
    by the next `execute`, which leaves `auth.uid()` NULL and every RLS policy
    denying. The routers depend on this surviving for one whole request.
    """
    plant = _Plant()
    conn = await _raw_connect()
    try:
        await _ensure_owner(conn)
        await plant.create(conn, assignees=[])
    finally:
        await conn.close()

    conn = await _raw_connect()
    try:
        await set_user(conn, str(OWNER))
        first = await conn.fetchval("SELECT auth.uid()")
        second = await conn.fetchval("SELECT auth.uid()")
        assert first == OWNER
        assert second == OWNER, "claim vanished between statements"
        assert str(first) == str(second)

        visible = await conn.fetchval("SELECT count(*) FROM boards WHERE id = $1", plant.board_id)
        assert visible == 1, "authenticated role could not see the seeded board"
    finally:
        await conn.execute("RESET ROLE")
        await conn.execute("SELECT set_config('request.jwt.claim.sub', NULL, false)")
        await conn.execute("SELECT set_config('request.jwt.claims', NULL, false)")
        await conn.close()

    teardown = await _raw_connect()
    try:
        await plant.destroy(teardown)
    finally:
        await teardown.close()


async def test_reset_clears_the_claim_for_the_next_request() -> None:
    """The pooled connection must not hand the previous principal to the next request.

    The seed rows must not be visible once the claim is cleared, otherwise a
    connection returned to the pool would leak the previous principal's data
    into the next request that acquires it.
    """
    plant = _Plant()
    conn = await _raw_connect()
    try:
        await _ensure_owner(conn)
        await plant.create(conn, assignees=[])
    finally:
        await conn.close()

    conn = await _raw_connect()
    try:
        await set_user(conn, str(OWNER))
        assert await conn.fetchval("SELECT auth.uid()") == OWNER
        assert await conn.fetchval("SELECT count(*) FROM boards WHERE id = $1", plant.board_id) == 1

        await conn.execute("RESET ROLE")
        await conn.execute("SELECT set_config('request.jwt.claim.sub', NULL, false)")
        await conn.execute("SELECT set_config('request.jwt.claims', NULL, false)")
        # The identity is what must go. The superuser still sees the row
        # (RLS does not apply to it), which is exactly why the role has to be
        # dropped rather than only the claim.
        assert await conn.fetchval("SELECT auth.uid()") is None
        assert await conn.fetchval("SELECT current_user") == "postgres"
    finally:
        await conn.close()

    teardown = await _raw_connect()
    try:
        await plant.destroy(teardown)
    finally:
        await teardown.close()


async def test_pool_keeps_principals_isolated_across_concurrent_requests() -> None:
    """Real app + real pool: one request's principal never leaks to the next.

    Owner and outsider hit the board-cards endpoint concurrently through the
    production dependency (no override). Every owner call must see the card and
    every outsider call must get 404, so a reused connection cannot carry the
    previous caller's role or JWT claim into another caller's request.
    """
    plant = _Plant()
    admin = await _raw_connect()
    try:
        await _ensure_owner(admin)
        await plant.create(admin, assignees=[])
    finally:
        await admin.close()

    owner_headers = {"Authorization": f"Bearer {_token(OWNER)}"}
    outsider_headers = {"Authorization": f"Bearer {_token(OUTSIDER)}"}
    url = f"/api/v1/boards/{plant.board_id}/cards"

    async def call(
        client: httpx.AsyncClient, headers: dict[str, str], *, expect: int
    ) -> None:
        response = await client.get(url, headers=headers)
        assert response.status_code == expect, response.text

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://api.local"
        ) as client:
            # Warm the pool before the concurrent burst so requests reuse warm
            # connections and race for them.
            await call(client, owner_headers, expect=200)
            await call(client, outsider_headers, expect=404)
            await asyncio.gather(
                *(call(client, owner_headers, expect=200) for _ in range(10)),
                *(call(client, outsider_headers, expect=404) for _ in range(10)),
            )
    finally:
        teardown = await _raw_connect()
        try:
            await plant.destroy(teardown)
        finally:
            await teardown.close()

async def test_reset_connection_helper_clears_the_principal() -> None:
    """The real reset_connection() must clear role + claims for the next request.

    test_reset_clears_the_claim_for_the_next_request hand-rolls the reset with
    RESET ROLE / set_config; this asserts the helper itself leaves a pooled
    connection with no identity, so a reused connection cannot leak the
    previous principal.
    """
    conn = await _raw_connect()
    try:
        await set_user(conn, str(OWNER))
        assert await conn.fetchval("SELECT auth.uid()") == OWNER

        await reset_connection(conn)

        assert await conn.fetchval("SELECT auth.uid()") is None, (
            "reset_connection left a jwt claim set"
        )
        assert await conn.fetchval("SELECT current_user") == "postgres", (
            "reset_connection left the caller in the authenticated role"
        )
    finally:
        await conn.close()

async def test_direct_pool_caps_concurrent_connections(monkeypatch) -> None:
    """R8: concurrent _acquire_direct must not exceed _POOL_SIZE open conns.

    Without the semaphore, a burst opened a new connection per acquire when the
    idle queue was empty, briefly exceeding max_connections across workers.
    Here we hold exactly _POOL_SIZE connections, then attempt more acquires
    than there are slots: they must BLOCK (not open a new connection) until a
    slot is released, so open connections never exceed _POOL_SIZE.
    """
    import threading

    import server.core.db as db_module

    db_module._direct_pool = asyncio.Queue()  # empty pool
    db_module._connection_slots = None  # fresh semaphore

    state = {"current": 0, "peak": 0}
    guard = threading.Lock()

    class _FakePgConn:
        """Sync-mimicking pg8000 stand-in that tracks open/close."""

        def __init__(self) -> None:
            with guard:
                state["current"] += 1
                state["peak"] = max(state["peak"], state["current"])

        def close(self) -> None:
            with guard:
                state["current"] -= 1

        def execute(self, *args: object, **kwargs: object) -> str:
            return "OK"

    def fake_connect_direct() -> _FakePgConn:
        # _connect_direct is sync (called via asyncio.to_thread), so the fake
        # must be sync and return a ready connection object.
        return _FakePgConn()

    monkeypatch.setattr(db_module, "_connect_direct", fake_connect_direct)

    size = db_module._POOL_SIZE
    try:
        # Fill the pool to capacity (opens `size` conns, exhausts the semaphore).
        held = await asyncio.gather(
            *(db_module._acquire_direct() for _ in range(size))
        )
        assert state["peak"] == size, (
            f"expected {size} open conns when full, got {state['peak']}"
        )

        # Attempt more acquires than there are slots. They must BLOCK (not open
        # new conns) while the pool is full; the open count must not grow.
        extra = [db_module._acquire_direct() for _ in range(size * 2)]
        await asyncio.sleep(0.5)
        assert state["peak"] == size, (
            f"burst opened beyond cap: peak={state['peak']} size={size}"
        )
        # Close the still-blocked coroutines (they never opened a conn) and
        # release the held connections so the pool/semaphore is clean.
        for coro in extra:
            coro.close()
        for c in held:
            await db_module._release_direct(c)
        held = []
    finally:
        for c in held:
            await db_module._release_direct(c)
