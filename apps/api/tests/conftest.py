"""Pytest fixtures for the FastAPI router suite.

Fixtures are seeded into the live Supabase Postgres container (port 54322),
which is already migrated and RLS-enabled. Each test runs against a
transaction that is rolled back at the end, so the suite never mutates the
database and tests stay independent.

The connection model mirrors production: connect as the Postgres superuser,
step into the `authenticated` role, and set `request.jwt.claim.sub` to the
principal. That is what Supabase RLS keys off, and it is the only way to
exercise the policies for real — the `authenticated` role is not
login-capable, and connecting as `postgres` bypasses RLS entirely.

The app's `get_db` dependency is overridden to hand out the fixture's
connection, so writes made through the app land in the same transaction the
fixture seeded.
"""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator

import httpx
import jwt
import pytest_asyncio

from server.core.db import Conn, get_db, open_conn
from server.main import app

TEST_JWT_SECRET = "test-only-not-a-real-secret-32-characters"

# The app constructs Settings at import time, so a test-only secret must be
# in place before any server module is imported.
os.environ.setdefault("TEAMMATE_SUPABASE_JWT_SECRET", TEST_JWT_SECRET)
os.environ.setdefault("TEAMMATE_ALLOW_HS256", "1")
# Stable issuer for test tokens; must equal the iss claim in make_token below.
os.environ.setdefault("TEAMMATE_SUPABASE_URL", "https://test.supabase.co")

JWT_SECRET = os.environ["TEAMMATE_SUPABASE_JWT_SECRET"]
DB_URL = os.environ.get(
    "TEAMMATE_DATABASE_URL",
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
)

# ---------------------------------------------------------------------------
# Principals — real users in the seeded database.
# ---------------------------------------------------------------------------
OWNER = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")
MEMBER = uuid.UUID("07299273-9c7c-48ce-9455-d05507f48a8c")
OUTSIDER = uuid.UUID("33333333-3333-3333-3333-333333333333")

# auth.users.instance_id. Matches the all-zeroes value policies.sql uses.
INSTANCE_ID = uuid.UUID("00000000-0000-0000-0000-000000000000")

# Workspace `fa2943df...` is owned by OWNER and has MEMBER as a member.
WORKSPACE_ID = uuid.UUID("fa2943df-e8bb-4d60-b8e2-dd6df6e03931")
BOARD_ID = uuid.UUID("d7462dfb-36b2-4cbe-a3ae-20899121575c")


def make_token(user_id: uuid.UUID) -> str:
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


def auth_header(user_id: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user_id)}"}


# ---------------------------------------------------------------------------
# Database fixtures
# ---------------------------------------------------------------------------
@pytest_asyncio.fixture
async def db_pool() -> AsyncIterator[Conn]:
    # pg8000 has no pool in this adapter; the "pool" is one connection per
    # test transaction, exposed so the override can share it.
    conn = open_conn(DB_URL, autocommit=False)
    try:
        yield conn
    finally:
        conn._conn.close()


@pytest_asyncio.fixture
async def db_conn(db_pool: Conn) -> AsyncIterator[Conn]:
    # pg8000 runs in a transaction by default (autocommit=False); the db_pool
    # fixture rolls it back / closes at the end so the suite never mutates the
    # database. db_conn only exposes it to the client override.
    yield db_pool


@pytest_asyncio.fixture
async def client(db_conn: Conn) -> AsyncIterator[httpx.AsyncClient]:
    """An async test client whose requests share the fixture's transaction."""

    async def _override_get_db() -> AsyncIterator[Conn]:
        yield db_conn

    app.dependency_overrides[get_db] = _override_get_db
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Seeded data
# ---------------------------------------------------------------------------
@pytest_asyncio.fixture
async def seeded(db_conn: Conn) -> dict[str, str]:
    """A board owned by OWNER, with one list, one card, and one comment."""

    list_id = uuid.uuid4()
    card_id = uuid.uuid4()
    comment_id = uuid.uuid4()

    # The principals must exist before anything can reference them. The
    # workspaces, boards, cards, comments, and activity tables all carry a
    # not null FK to auth.users, so inserting those rows first fails with a
    # ForeignKeyViolation. This mirrors what policies.sql does with
    # fixture identities, matched to the UUIDs this module declares.
    await db_conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        OWNER,
        "owner@example.test",
        INSTANCE_ID,
    )
    await db_conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at,"
        "  raw_user_meta_data)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now(),"
        "          jsonb_build_object('display_name', 'Member Person'))"
        " ON CONFLICT (id) DO UPDATE SET raw_user_meta_data = EXCLUDED.raw_user_meta_data",
        MEMBER,
        "member@example.test",
        INSTANCE_ID,
    )
    await db_conn.execute(
        "INSERT INTO auth.users"
        " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
        " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
        " ON CONFLICT (id) DO NOTHING",
        OUTSIDER,
        "outsider@example.test",
        INSTANCE_ID,
    )

    await db_conn.execute(
        "INSERT INTO workspaces (id, name, slug, created_by) VALUES ($1, $2, $3, $4)"
        " ON CONFLICT DO NOTHING",
        WORKSPACE_ID,
        "Test Workspace",
        "test-workspace",
        str(OWNER),
    )
    await db_conn.execute(
        "INSERT INTO boards (id, workspace_id, name, created_by) VALUES ($1, $2, $3, $4)"
        " ON CONFLICT DO NOTHING",
        BOARD_ID,
        WORKSPACE_ID,
        "Test Board",
        str(OWNER),
    )
    await db_conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)"
        " ON CONFLICT DO NOTHING",
        WORKSPACE_ID,
        OWNER,
        "owner",
    )
    await db_conn.execute(
        "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)"
        " ON CONFLICT DO NOTHING",
        WORKSPACE_ID,
        MEMBER,
        "member",
    )

    await db_conn.execute(
        "INSERT INTO lists (id, board_id, name) VALUES ($1, $2, $3)",
        list_id,
        BOARD_ID,
        "Backlog",
    )
    await db_conn.execute(
        "INSERT INTO cards (id, list_id, title, created_by) VALUES ($1, $2, $3, $4)",
        card_id,
        list_id,
        "Wire the board shell",
        str(OWNER),
    )
    await db_conn.execute(
        "INSERT INTO comments (id, card_id, author_id, body) VALUES ($1, $2, $3, $4)",
        comment_id,
        card_id,
        str(OWNER),
        "Looks good.",
    )

    await db_conn.execute("SET ROLE authenticated")
    await db_conn.execute("SELECT set_config('request.jwt.claim.sub', $1, true)", str(OWNER))

    return {
        "workspace_id": str(WORKSPACE_ID),
        "board_id": str(BOARD_ID),
        "list_id": str(list_id),
        "card_id": str(card_id),
        "comment_id": str(comment_id),
    }


__all__ = [
    "BOARD_ID",
    "MEMBER",
    "OUTSIDER",
    "OWNER",
    "WORKSPACE_ID",
    "auth_header",
    "client",
    "db_conn",
    "db_pool",
    "make_token",
    "seeded",
]
