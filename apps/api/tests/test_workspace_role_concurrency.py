"""Concurrent last-owner demotions must serialize on the workspace row lock.

The API handler and the membership trigger both lock the workspace row before
reading the owner count. This test opens two authenticated connections and has
both demote themselves from a two-owner workspace. The first holds the lock,
the second blocks, the first commit leaves one owner, so the second must fail
with 23514 and the final roster must have one owner.
"""

from __future__ import annotations

import asyncio
import contextlib
import uuid

from server.core.db import LastOwnerViolationError, open_conn
from tests.conftest import DB_URL, INSTANCE_ID


async def _wait_for_blocked(observer, pid: int, *, wait_timeout: float = 5.0) -> None:
    deadline = asyncio.get_event_loop().time() + wait_timeout
    while asyncio.get_event_loop().time() < deadline:
        blocked = await observer.fetchval(
            "SELECT count(*) FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'",
            pid,
        )
        if blocked:
            return
        await asyncio.sleep(0.02)
    raise AssertionError(f"timed out waiting for pid {pid} to block on a lock")


async def test_concurrent_last_owner_demotions_one_wins() -> None:
    owner_a = uuid.uuid4()
    owner_b = uuid.uuid4()
    workspace_id = uuid.uuid4()

    setup = open_conn(DB_URL, autocommit=True)
    try:
        for owner in (owner_a, owner_b):
            await setup.execute(
                "INSERT INTO auth.users"
                " (id, email, instance_id, aud, role, encrypted_password, created_at, updated_at)"
                " VALUES ($1, $2, $3, 'authenticated', 'authenticated', 'x', now(), now())"
                " ON CONFLICT (id) DO NOTHING",
                str(owner),
                f"concurrency-{owner}@example.test",
                INSTANCE_ID,
            )
        await setup.execute(
            "INSERT INTO workspaces (id, name, slug, created_by)"
            " VALUES ($1, $2, $3, $4)"
            " ON CONFLICT (id) DO NOTHING",
            str(workspace_id),
            "Concurrency Workspace",
            f"concurrency-{workspace_id.hex[:12]}",
            str(owner_a),
        )
        await setup.execute(
            "INSERT INTO workspace_members (workspace_id, user_id, role)"
            " VALUES ($1, $2, 'owner')"
            " ON CONFLICT (workspace_id, user_id) DO NOTHING",
            str(workspace_id),
            str(owner_a),
        )
        await setup.execute(
            "INSERT INTO workspace_members (workspace_id, user_id, role)"
            " VALUES ($1, $2, 'owner')"
            " ON CONFLICT (workspace_id, user_id) DO NOTHING",
            str(workspace_id),
            str(owner_b),
        )
    finally:
        await setup.close()

    conn_a = open_conn(DB_URL, autocommit=False)
    conn_b = open_conn(DB_URL, autocommit=False)
    observer = open_conn(DB_URL, autocommit=True)
    result: dict[str, object] = {}
    try:
        for conn, user_id in ((conn_a, owner_a), (conn_b, owner_b)):
            await conn.execute("SET ROLE authenticated")
            await conn.execute(
                "SELECT set_config('request.jwt.claim.sub', $1, false)",
                str(user_id),
            )
        pid_b = await conn_b.fetchval("SELECT pg_backend_pid()")

        async def demote_a() -> None:
            await conn_a.execute(
                "UPDATE workspace_members SET role = 'member'"
                " WHERE workspace_id = $1 AND user_id = $2",
                str(workspace_id),
                str(owner_a),
            )

        async def demote_b() -> None:
            try:
                await conn_b.execute(
                    "UPDATE workspace_members SET role = 'member'"
                    " WHERE workspace_id = $1 AND user_id = $2",
                    str(workspace_id),
                    str(owner_b),
                )
                result["status"] = "updated"
            except Exception as exc:
                result["error"] = exc

        task_a = asyncio.create_task(demote_a())
        # Let A execute and hold the workspace row lock.
        await asyncio.sleep(0.2)
        assert task_a.done(), "first demotion should complete (lock held, tx open)"

        task_b = asyncio.create_task(demote_b())
        await _wait_for_blocked(observer, pid_b)
        assert not task_b.done(), "second demotion must block while first holds lock"

        await conn_a.commit()
        await task_a
        await task_b

        assert "error" in result, result
        assert isinstance(result["error"], LastOwnerViolationError), result["error"]
        owner_count = await conn_a.fetchval(
            "SELECT count(*) FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
            str(workspace_id),
        )
        assert owner_count == 1
    finally:
        for conn in (conn_a, conn_b):
            with contextlib.suppress(Exception):
                await conn.rollback()
            with contextlib.suppress(Exception):
                await conn.close()
        await observer.execute("DELETE FROM workspaces WHERE id = $1", str(workspace_id))
        await observer.execute("DELETE FROM auth.users WHERE id = $1", str(owner_a))
        await observer.execute("DELETE FROM auth.users WHERE id = $1", str(owner_b))
        await observer.close()
