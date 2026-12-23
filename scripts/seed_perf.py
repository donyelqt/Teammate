"""Seed a load dataset for the non-blocking CI perf job.

Mirrors the schema the API expects (workspaces, boards, lists, cards, and the
auth.users / workspace_members rows the RLS policies require) and mints a
member token the harness can use. Idempotent: re-running cleans the perf
board's rows first. Uses the same test JWT secret as the test suite so the
API verifies tokens the same way.

Run after Supabase is up, e.g.:
    python scripts/seed_perf.py
    TEAMMATE_DATABASE_URL=... python scripts/seed_perf.py
Prints `TOKEN=...` and `BOARD=...` to stdout for the caller.
"""

from __future__ import annotations

import os
import sys
import uuid

import jwt
import pg8000

DATABASE_URL = os.environ.get(
    "TEAMMATE_DATABASE_URL",
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
)
JWT_SECRET = os.environ.get(
    "TEAMMATE_SUPABASE_JWT_SECRET", "test-only-not-a-real-secret-32-characters"
)
INSTANCE_ID = "00000000-0000-0000-0000-000000000000"

# A fixed member and board so runs are comparable across attempts.
MEMBER = uuid.UUID("07299273-9c7c-48ce-9455-d05507f48a8c")
OWNER = uuid.UUID("531eadaa-47b5-4b1e-9d77-30568165b879")
PERF_WORKSPACE = uuid.UUID("c0ffee00-0000-4000-8000-000000000001")
PERF_BOARD = uuid.UUID("c0ffee00-0000-4000-8000-000000000002")
LIST_COUNT = 20
CARDS_PER_LIST = 25


def connect() -> pg8000.Connection:
    return pg8000.connect(
        user="postgres",
        password="postgres",
        host="127.0.0.1",
        port=54322,
        database="postgres",
    )


def main() -> int:
    conn = connect()
    try:
        with conn.cursor() as cur:
            # Clean any prior perf run for these fixed IDs.
            cur.execute(
                "DELETE FROM cards WHERE list_id IN (SELECT id FROM lists WHERE board_id = %s)",
                (PERF_BOARD,),
            )
            cur.execute("DELETE FROM lists WHERE board_id = %s", (PERF_BOARD,))
            cur.execute("DELETE FROM boards WHERE id = %s", (PERF_BOARD,))
            cur.execute("DELETE FROM workspaces WHERE id = %s", (PERF_WORKSPACE,))
            for uid in (MEMBER, OWNER):
                cur.execute(
                    "INSERT INTO auth.users (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
                    " VALUES (%s, %s, %s, 'authenticated', 'authenticated', 'x', now(), now())"
                    " ON CONFLICT (id) DO NOTHING",
                    (str(uid), f"perf-{uid}@example.test", INSTANCE_ID),
                )
            cur.execute(
                "INSERT INTO workspaces (id, name, slug, created_by) VALUES (%s, %s, %s, %s)"
                " ON CONFLICT (id) DO NOTHING",
                (str(PERF_WORKSPACE), "Perf Workspace", "perf-workspace", str(OWNER)),
            )
            cur.execute(
                "INSERT INTO boards (id, workspace_id, name, created_by) VALUES (%s, %s, %s, %s)"
                " ON CONFLICT (id) DO NOTHING",
                (str(PERF_BOARD), str(PERF_WORKSPACE), "Perf Board", str(OWNER)),
            )
            cur.execute(
                "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (%s, %s, %s)"
                " ON CONFLICT DO NOTHING",
                (str(PERF_WORKSPACE), str(OWNER), "owner"),
            )
            cur.execute(
                "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (%s, %s, %s)"
                " ON CONFLICT DO NOTHING",
                (str(PERF_WORKSPACE), str(MEMBER), "member"),
            )
            for i in range(LIST_COUNT):
                list_id = uuid.uuid4()
                cur.execute(
                    "INSERT INTO lists (id, board_id, name, position) VALUES (%s, %s, %s, %s)",
                    (str(list_id), str(PERF_BOARD), f"List {i}", i),
                )
                for j in range(CARDS_PER_LIST):
                    cur.execute(
                        "INSERT INTO cards (id, list_id, title, created_by, position)"
                        " VALUES (%s, %s, %s, %s, %s)",
                        (str(uuid.uuid4()), str(list_id), f"Card {j}", str(OWNER), j),
                    )
        conn.commit()
    finally:
        conn.close()

    token = jwt.encode(
        {"sub": str(MEMBER), "role": "authenticated", "exp": 2**31 - 1},
        JWT_SECRET,
        algorithm="HS256",
    )
    print(f"TOKEN={token}")
    print(f"BOARD={PERF_BOARD}")
    print(f"cards={LIST_COUNT * CARDS_PER_LIST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
