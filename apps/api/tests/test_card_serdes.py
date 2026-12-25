"""Regression tests for the card id-array serialisation path.

`assignee_ids` is a `uuid[]` column, so asyncpg decodes each element to
`UUID` even though the column value is a list. `CardResponse` declares
`list[str]`, so the raw UUID objects were rejected and every card route
raised a 500 for a card that had assignees.

The test drives the app through its own pool, which is the autocommit mode
the routers run in. The shared-transaction suite cannot see this, because a
transaction-local `set_config` survives there.
"""

from __future__ import annotations

import os
import uuid

import httpx
import jwt

from server.core.db import Conn, open_conn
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
ISOLATION_MEMBER = uuid.UUID("88888888-8888-4888-8888-888888888888")
ISOLATION_OUTSIDER = uuid.UUID("99999999-9999-4999-9999-999999999999")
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


async def _connect() -> Conn:
    conn = open_conn(DB_URL, autocommit=True)
    await conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        OWNER,
        "owner@example.test",
        INSTANCE_ID,
    )
    return conn


async def close_pool() -> None:
    """No-op: the adapter opens per-request connections, so there is no
    process-wide pool to close. Kept as a seam for callers."""


async def _ensure_user(conn: Conn, user_id: uuid.UUID, email: str) -> None:
    await conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        user_id,
        email,
        INSTANCE_ID,
    )


async def _discard_pool() -> None:
    """Close the process-wide direct pool so the test starts clean."""
    from server.core.db import close_db_pool

    await close_db_pool()


async def _seed() -> dict[str, str]:
    conn = await _connect()
    workspace_id = uuid.uuid4()
    board_id = uuid.uuid4()
    list_id = uuid.uuid4()
    card_id = uuid.uuid4()
    await conn.execute(
        "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)",
        workspace_id,
        "Regression Workspace",
        f"regr-{str(workspace_id)[:8]}",
        str(OWNER),
    )
    await conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role)"
        " VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        workspace_id,
        OWNER,
        "owner",
    )
    await conn.execute(
        "INSERT INTO boards (id, workspace_id, name, created_by) VALUES ($1, $2, $3, $4)",
        board_id,
        workspace_id,
        "Regression Board",
        str(OWNER),
    )
    await conn.execute(
        "INSERT INTO lists (id, board_id, name) VALUES ($1, $2, $3)",
        list_id,
        board_id,
        "Backlog",
    )
    await conn.execute(
        "INSERT INTO cards (id, list_id, title, created_by, assignee_ids)"
        " VALUES ($1, $2, $3, $4, $5)",
        card_id,
        list_id,
        "Regression card",
        str(OWNER),
        [OWNER],
    )
    await conn.close()
    return {
        "board_id": str(board_id),
        "list_id": str(list_id),
        "card_id": str(card_id),
        "workspace_id": str(workspace_id),
    }


async def _destroy(seeded: dict[str, str]) -> None:
    conn = open_conn(DB_URL, autocommit=True)
    try:
        await conn.execute("DELETE FROM comments WHERE card_id = $1", seeded["card_id"])
        await conn.execute("DELETE FROM cards WHERE id = $1", seeded["card_id"])
        await conn.execute("DELETE FROM lists WHERE id = $1", seeded["list_id"])
        await conn.execute("DELETE FROM boards WHERE id = $1", seeded["board_id"])
        await conn.execute("DELETE FROM workspaces WHERE id = $1", seeded["workspace_id"])
        await conn.execute(
            "DELETE FROM workspace_members WHERE workspace_id = $1",
            seeded["workspace_id"],
        )
    finally:
        await conn.close()


async def test_card_routes_serve_uuid_arrays() -> None:
    """`assignee_ids` must serialise as str through the app's own pool.

    `_stringify` used to inspect only the top-level value, so a `uuid[]`
    column stayed a list of `UUID` and `CardResponse.assignee_ids: list[str]`
    raised a ValidationError, surfacing as a 500 on every card route for a
    card that has assignees. `update_card`'s no-fields path also skipped the
    coercion entirely.
    """
    seeded = await _seed()

    await _discard_pool()
    headers = {"Authorization": f"Bearer {_token(OUTSIDER)}"}
    owner_headers = {"Authorization": f"Bearer {_token(OWNER)}"}

    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            board = await client.get(
                f"/api/v1/boards/{seeded['board_id']}/cards", headers=owner_headers
            )
            assert board.status_code == 200, board.text
            cards = board.json()
            assert [c["id"] for c in cards] == [seeded["card_id"]]
            assert cards[0]["assignee_ids"] == [str(OWNER)]

            listed = await client.get(
                f"/api/v1/boards/{seeded['board_id']}/lists/{seeded['list_id']}/cards",
                headers=owner_headers,
            )
            assert listed.status_code == 200, listed.text
            assert listed.json()[0]["assignee_ids"] == [str(OWNER)]

            patched = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=owner_headers,
                json={"position": 7},
            )
            assert patched.status_code == 200, patched.text
            assert patched.json()["assignee_ids"] == [str(OWNER)]
            assert patched.json()["position"] == 7

            empty = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}", headers=owner_headers, json={}
            )
            assert empty.status_code == 200, empty.text
            assert empty.json()["assignee_ids"] == [str(OWNER)]

            # The claim must not leak between requests, or a different
            # principal would see this owner's boards.
            outsider = await client.get("/api/v1/boards", headers=headers)
            assert outsider.status_code == 200, outsider.text
            assert outsider.json() == []
    finally:
        app.dependency_overrides.clear()
        await close_pool()
        await _destroy(seeded)


async def test_cross_workspace_move_and_assignee_validation() -> None:
    seeded = await _seed()
    conn = await _connect()
    second_ws = uuid.uuid4()
    second_board = uuid.uuid4()
    second_list = uuid.uuid4()
    try:
        await conn.execute(
            "INSERT INTO workspaces (id, name, slug, created_by) "
            "VALUES ($1, $2, $3, $4)",
            second_ws,
            "Second Workspace",
            f"regr2-{second_ws.hex[:12]}",
            str(OWNER),
        )
        await conn.execute(
            "INSERT INTO workspace_members (workspace_id, user_id, role) "
            "VALUES ($1, $2, $3)",
            second_ws,
            OWNER,
            "owner",
        )
        await conn.execute(
            "INSERT INTO boards (id, workspace_id, name, created_by) "
            "VALUES ($1, $2, $3, $4)",
            second_board,
            second_ws,
            "Second Board",
            str(OWNER),
        )
        await conn.execute(
            "INSERT INTO lists (id, board_id, name) VALUES ($1, $2, $3)",
            second_list,
            second_board,
            "Second List",
        )
    finally:
        await conn.close()

    headers = {"Authorization": f"Bearer {_token(OWNER)}"}
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            moved = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=headers,
                json={"list_id": str(second_list)},
            )
            assert moved.status_code == 409, moved.text

            bad_assignee = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=headers,
                json={"assignee_ids": [str(OUTSIDER)]},
            )
            assert bad_assignee.status_code == 400, bad_assignee.text

            good_assignee = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=headers,
                json={"assignee_ids": [str(OWNER)]},
            )
            assert good_assignee.status_code == 200, good_assignee.text
            assert good_assignee.json()["assignee_ids"] == [str(OWNER)]
    finally:
        conn = open_conn(DB_URL, autocommit=True)
        try:
            await conn.execute("SET session_replication_role = replica")
            await conn.execute("DELETE FROM lists WHERE id = $1", str(second_list))
            await conn.execute("DELETE FROM boards WHERE id = $1", str(second_board))
            await conn.execute(
                "DELETE FROM workspace_members WHERE workspace_id = $1", str(second_ws)
            )
            await conn.execute("DELETE FROM workspaces WHERE id = $1", str(second_ws))
        finally:
            await conn.execute("RESET session_replication_role")
            await conn.close()
        await _destroy(seeded)


async def test_create_card_validates_assignees() -> None:
    """Create must validate assignees against the target workspace, not just updates."""
    seeded = await _seed()
    headers = {"Authorization": f"Bearer {_token(OWNER)}"}
    transport = httpx.ASGITransport(app=app)
    created_id: str | None = None
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            invalid = await client.post(
                f"/api/v1/boards/{seeded['board_id']}/lists/{seeded['list_id']}/cards",
                headers=headers,
                json={"title": "Bad assignee", "assignee_ids": [str(OUTSIDER)]},
            )
            assert invalid.status_code == 400, invalid.text

            valid = await client.post(
                f"/api/v1/boards/{seeded['board_id']}/lists/{seeded['list_id']}/cards",
                headers=headers,
                json={"title": "Good assignee", "assignee_ids": [str(OWNER)]},
            )
            assert valid.status_code == 201, valid.text
            created_id = valid.json()["id"]
            assert valid.json()["assignee_ids"] == [str(OWNER)]
    finally:
        conn = open_conn(DB_URL, autocommit=True)
        try:
            if created_id is not None:
                await conn.execute("DELETE FROM cards WHERE id = $1", created_id)
        finally:
            await conn.close()
        await _destroy(seeded)


async def test_member_of_one_workspace_cannot_see_or_write_another() -> None:
    """Membership in A must not expose B, and B members must not be assignable
    into A."""
    seeded = await _seed()
    conn = await _connect()
    await _ensure_user(conn, ISOLATION_MEMBER, "isolation-member@example.test")
    await _ensure_user(conn, ISOLATION_OUTSIDER, "isolation-outsider@example.test")

    await conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')",
        seeded["workspace_id"],
        ISOLATION_MEMBER,
    )

    second_ws = uuid.uuid4()
    second_board = uuid.uuid4()
    second_list = uuid.uuid4()
    second_card = uuid.uuid4()
    await conn.execute(
        "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)",
        second_ws,
        "Isolation Workspace",
        f"iso-{second_ws.hex[:12]}",
        str(OWNER),
    )
    await conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role) "
        "VALUES ($1, $2, 'owner'), ($1, $3, 'member')",
        second_ws,
        OWNER,
        ISOLATION_OUTSIDER,
    )
    await conn.execute(
        "INSERT INTO boards (id, workspace_id, name, created_by) VALUES ($1, $2, $3, $4)",
        second_board,
        second_ws,
        "Isolation Board",
        str(OWNER),
    )
    await conn.execute(
        "INSERT INTO lists (id, board_id, name) VALUES ($1, $2, $3)",
        second_list,
        second_board,
        "Backlog",
    )
    await conn.execute(
        "INSERT INTO cards (id, list_id, title, created_by) VALUES ($1, $2, $3, $4)",
        second_card,
        second_list,
        "Foreign card",
        str(OWNER),
    )
    await conn.close()

    member_headers = {"Authorization": f"Bearer {_token(ISOLATION_MEMBER)}"}
    outsider_headers = {"Authorization": f"Bearer {_token(ISOLATION_OUTSIDER)}"}
    transport = httpx.ASGITransport(app=app)
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            member_boards = await client.get("/api/v1/boards", headers=member_headers)
            assert member_boards.status_code == 200
            member_board_ids = {board["id"] for board in member_boards.json()}
            assert seeded["board_id"] in member_board_ids
            assert str(second_board) not in member_board_ids

            hidden = await client.get(
                f"/api/v1/boards/{second_board}", headers=member_headers
            )
            assert hidden.status_code == 404

            cross_create = await client.post(
                f"/api/v1/boards/{second_board}/lists/{second_list}/cards",
                headers=member_headers,
                json={"title": "Cross-workspace create"},
            )
            assert cross_create.status_code in (403, 404)

            bad_assignee = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=member_headers,
                json={"assignee_ids": [str(ISOLATION_OUTSIDER)]},
            )
            assert bad_assignee.status_code == 400, bad_assignee.text

            outsider_boards = await client.get("/api/v1/boards", headers=outsider_headers)
            assert outsider_boards.status_code == 200
            outsider_board_ids = {board["id"] for board in outsider_boards.json()}
            assert str(second_board) in outsider_board_ids
            assert seeded["board_id"] not in outsider_board_ids

            cross_patch = await client.patch(
                f"/api/v1/cards/{seeded['card_id']}",
                headers=outsider_headers,
                json={"title": "Cross-workspace patch"},
            )
            assert cross_patch.status_code in (403, 404)
    finally:
        conn = open_conn(DB_URL, autocommit=True)
        try:
            await conn.execute("SET session_replication_role = replica")
            await conn.execute("DELETE FROM cards WHERE id = $1", second_card)
            await conn.execute("DELETE FROM lists WHERE id = $1", second_list)
            await conn.execute("DELETE FROM boards WHERE id = $1", second_board)
            await conn.execute(
                "DELETE FROM workspace_members WHERE workspace_id = $1", str(second_ws)
            )
            await conn.execute("DELETE FROM workspaces WHERE id = $1", str(second_ws))
            await conn.execute("RESET session_replication_role")
        finally:
            await conn.close()
        await _destroy(seeded)
