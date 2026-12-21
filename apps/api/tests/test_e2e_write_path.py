"""End-to-end test through the real app: create -> list -> patch, persisted.

Runs the real FastAPI app (no dependency overrides) against the local Supabase
Postgres, with a real ES256 access token, so the JWT verification (JWKS via the
CPython fetch fallback) and the write path (get_db commit) are exercised for real.

Skips when the local Supabase stack isn't reachable (e.g. CI, where Docker image
pulls can fail), so the suite stays green without this test's infra.
"""

from __future__ import annotations

import base64
import json as _json
import os
import socket
import uuid

import httpx
import pg8000
import pytest

# pg8000 must use numeric placeholders ($1, $2) to match the app's SQL.
pg8000.paramstyle = "numeric"

os.environ.setdefault(
    "TEAMMATE_DATABASE_URL",
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
)
os.environ.setdefault("TEAMMATE_SUPABASE_URL", "http://127.0.0.1:54321")
os.environ.setdefault(
    "TEAMMATE_SUPABASE_JWT_SECRET",
    "super-secret-jwt-token-with-at-least-32-characters-long",
)

from server.main import app  # noqa: E402

PUBLISHABLE_KEY = os.environ.get("SUPABASE_ANON", "postgres")
SUPABASE_URL = os.environ["TEAMMATE_SUPABASE_URL"]
DB_URL = os.environ["TEAMMATE_DATABASE_URL"]
INSTANCE_ID = "00000000-0000-0000-0000-000000000000"


def _local_stack_up() -> bool:
    """True if local Supabase auth + DB are both reachable."""
    try:
        with socket.create_connection(("127.0.0.1", 54322), timeout=2):
            pass
    except OSError:
        return False
    try:
        r = httpx.get(f"{SUPABASE_URL}/auth/v1/health", timeout=3)
        return r.status_code == 200
    except httpx.HTTPError:
        return False


LOCAL_STACK = _local_stack_up()
requires_local_supabase = pytest.mark.skipif(
    not LOCAL_STACK, reason="local Supabase stack not reachable"
)


def _admin_conn():
    """A raw superuser connection for seeding (RLS bypassed)."""
    pg8000.paramstyle = "numeric"
    return pg8000.connect(
        user="postgres",
        password="postgres",
        host="127.0.0.1",
        port=54322,
        database="postgres",
        ssl_context=None,
    )


def _signup_and_signin(email: str, password: str) -> str:
    """Create (if needed) a local user and return an ES256 access token."""
    headers = {"apikey": PUBLISHABLE_KEY, "Content-Type": "application/json"}
    httpx.post(
        f"{SUPABASE_URL}/auth/v1/signup",
        headers=headers,
        json={"email": email, "password": password},
        timeout=10,
    )
    r = httpx.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers=headers,
        json={"email": email, "password": password},
        timeout=10,
    )
    r.raise_for_status()
    return r.json()["access_token"]


def _user_id_from_token(token: str) -> str:
    payload = token.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    return _json.loads(base64.urlsafe_b64decode(payload))["sub"]


def _setup_principal(email: str, password: str) -> tuple[str, str, str, str]:
    """Create a user, workspace, membership, board and list; return ids + token."""
    token = _signup_and_signin(email, password)
    user_id = _user_id_from_token(token)

    ws_id = uuid.uuid4()
    board_id = uuid.uuid4()
    list_id = uuid.uuid4()
    # Inline literals: no placeholders, so pg8000 paramstyle can't interfere.
    conn = _admin_conn()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO auth.users (id, email, instance_id, aud, role,"
                f" encrypted_password, created_at, updated_at)"
                f" VALUES ('{user_id}','{email}','{INSTANCE_ID}',"
                f"'authenticated','authenticated','x',now(),now())"
                " ON CONFLICT (id) DO NOTHING"
            )
            cur.execute(
                "INSERT INTO workspaces (id, name, slug, created_by)"
                f" VALUES ('{ws_id}','E2E Workspace','e2e-{ws_id}','{user_id}')"
            )
            cur.execute(
                "INSERT INTO workspace_members (workspace_id, user_id, role)"
                f" VALUES ('{ws_id}','{user_id}','owner')"
            )
            cur.execute(
                "INSERT INTO boards (id, workspace_id, name, created_by)"
                f" VALUES ('{board_id}','{ws_id}','E2E Board','{user_id}')"
            )
            cur.execute(
                f"INSERT INTO lists (id, board_id, name) VALUES ('{list_id}','{board_id}','Todo')"
            )
        conn.commit()
    finally:
        conn.close()
    return token, str(ws_id), str(board_id), str(list_id)


@requires_local_supabase
@pytest.mark.asyncio
async def test_card_create_list_patch_persists() -> None:
    email = f"e2e-{uuid.uuid4().hex[:8]}@test.local"
    password = "e2e-pass-12345"
    token, ws_id, board_id, list_id = _setup_principal(email, password)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        headers = {"Authorization": f"Bearer {token}"}

        # create a board through the API (proves the real POST path)
        r = await client.post(
            "/api/v1/boards",
            headers=headers,
            json={"workspace_id": ws_id, "name": "E2E Board 2"},
        )
        assert r.status_code == 201, r.text
        board2 = r.json()["id"]

        # create a card through the API (real INSERT ... RETURNING)
        r = await client.post(
            f"/api/v1/boards/{board_id}/lists/{list_id}/cards",
            headers=headers,
            json={"title": "E2E card via API"},
        )
        assert r.status_code == 201, r.text
        card = r.json()
        assert card["title"] == "E2E card via API"
        card_id = card["id"]

        # list cards -> the created card must be present (persisted)
        r = await client.get(f"/api/v1/boards/{board_id}/cards", headers=headers)
        assert r.status_code == 200, r.text
        assert any(c["id"] == card_id for c in r.json()), "card not persisted"

        # patch the card (real UPDATE) and re-read to confirm persistence
        r = await client.patch(
            f"/api/v1/cards/{card_id}",
            headers=headers,
            json={"description": "patched in e2e"},
        )
        assert r.status_code == 200, r.text
        assert r.json()["description"] == "patched in e2e"

        r = await client.get(f"/api/v1/boards/{board_id}/cards", headers=headers)
        assert r.status_code == 200, r.text
        updated = next(c for c in r.json() if c["id"] == card_id)
        assert updated["description"] == "patched in e2e"

        # the board created via API is visible too
        r = await client.get("/api/v1/boards", headers=headers)
        assert r.status_code == 200, r.text
        assert board2 in [b["id"] for b in r.json()]
