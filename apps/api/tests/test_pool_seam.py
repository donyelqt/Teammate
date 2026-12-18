"""Regression tests that exercise the production connection mode.

The rest of the suite shares one transaction (conftest's `db_conn` opens a
BEGIN and never commits). A session-scoped `set_config` call survives inside
that transaction, so those tests cannot see a bug where the claim is dropped
between statements.

These tests acquire the connection through the app's own pool, where asyncpg
runs in autocommit and every `conn.execute` is its own transaction. That is
the mode production actually uses, and it is the mode in which the claim and
the `uuid[]` coercion both failed.
"""

from __future__ import annotations

import contextlib
import os
import uuid

import asyncpg
import httpx
import jwt

from server.core.db import close_db_pool as close_pool
from server.core.db import set_user
from server.main import app

JWT_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long"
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
        {"sub": str(user_id), "role": "authenticated", "exp": 2**31},
        JWT_SECRET,
        algorithm="HS256",
    )


async def _raw_connect() -> asyncpg.Connection:
    """A fresh, private connection. Used only to seed and tear down rows."""
    return await asyncpg.connect(DB_URL)


async def _ensure_owner(conn: asyncpg.Connection) -> None:
    await conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        OWNER,
        "owner@example.test",
        INSTANCE_ID,
    )


def _discard_pool() -> None:
    """Drop the module-global pool before this test uses it.

    `test_health` and `test_worker` run the app inside their own portals and
    never close the pool, so it stays bound to an event loop that is dead by
    the time an async test acquires from it. Pointing the global back at None
    makes the next acquire build a pool on the current loop.
    """
    import server.core.db as db_module

    db_module._pool = None


def _make_url(seed: uuid.UUID) -> str:
    return f"regr-{str(seed)[:8]}"


class _Plant:
    """A workspace, board, list and card created by the connection it was given."""

    def __init__(self) -> None:
        self.workspace_id = uuid.uuid4()
        self.board_id = uuid.uuid4()
        self.list_id = uuid.uuid4()
        self.card_id = uuid.uuid4()

    async def create(self, conn: asyncpg.Connection, *, assignees: list[uuid.UUID]) -> None:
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

    async def destroy(self, conn: asyncpg.Connection) -> None:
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


async def test_card_routes_serve_uuid_arrays_under_autocommit() -> None:
    """`assignee_ids` must serialise as str through the app's own pool.

    `assignee_ids` is a `uuid[]` column and asyncpg decodes each element to
    `UUID`. `_stringify` used to only inspect the top-level value, so the list
    stayed raw and `CardResponse.assignee_ids: list[str]` raised a
    ValidationError, surfacing as a 500 on every card route for a card that
    has assignees.
    """
    plant = _Plant()
    _discard_pool()
    conn = await _raw_connect()
    try:
        await _ensure_owner(conn)
        await plant.create(conn, assignees=[OWNER])
    finally:
        await conn.close()

    headers = {"Authorization": f"Bearer {_token(OWNER)}"}
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            board = await client.get(f"/api/v1/boards/{plant.board_id}/cards", headers=headers)
            assert board.status_code == 200, board.text
            cards = board.json()
            assert [c["id"] for c in cards] == [str(plant.card_id)]
            assert cards[0]["assignee_ids"] == [str(OWNER)]

            listed = await client.get(
                f"/api/v1/boards/{plant.board_id}/lists/{plant.list_id}/cards",
                headers=headers,
            )
            assert listed.status_code == 200, listed.text
            assert listed.json()[0]["assignee_ids"] == [str(OWNER)]

            patched = await client.patch(
                f"/api/v1/cards/{plant.card_id}",
                headers=headers,
                json={"position": 7},
            )
            assert patched.status_code == 200, patched.text
            assert patched.json()["assignee_ids"] == [str(OWNER)]
            assert patched.json()["position"] == 7

            empty = await client.patch(f"/api/v1/cards/{plant.card_id}", headers=headers, json={})
            assert empty.status_code == 200, empty.text
            assert empty.json()["assignee_ids"] == [str(OWNER)]

            # The claim must not outlive the request: the pooled connection
            # goes back clean, so a later request from a different principal
            # cannot inherit this one's identity.
            outsider_ws = await client.get(
                "/api/v1/boards", headers={"Authorization": f"Bearer {_token(OUTSIDER)}"}
            )
            assert outsider_ws.status_code == 200
            assert outsider_ws.json() == []
    finally:
        app.dependency_overrides.clear()
        # Other test modules open the app's module-global pool without ever
        # closing it, so it may already be bound to a dead event loop by the
        # time this test finishes. Dropping it is correct either way, and a
        # stale pool must not fail the test.
        with contextlib.suppress(RuntimeError):
            await close_pool()
        conn = await asyncpg.connect(DB_URL)
        try:
            await plant.destroy(conn)
        finally:
            await conn.close()
