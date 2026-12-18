"""Pooled asyncpg access.

Connects as the Postgres superuser and steps into the `authenticated` role
per request, so Supabase RLS policies (which key off `auth.uid()` ->
`request.jwt.claim.sub`) actually gate every query. A direct `authenticated`
connection is impossible: that role is not login-capable, and connecting as
`postgres` bypasses RLS entirely.

The role and claim are reset when the connection returns to the pool, so a
pooled connection never leaks the previous request's principal into the next.
"""

from __future__ import annotations

import asyncpg

from .config import get_settings

_pool: asyncpg.Pool | None = None


async def get_db_pool() -> asyncpg.Pool | None:
    """Return the process-wide connection pool, or None when no URL is configured."""
    global _pool
    if _pool is None:
        settings = get_settings()
        if not settings.database_url:
            return None
        _pool = await asyncpg.create_pool(
            settings.database_url,
            min_size=1,
            max_size=10,
        )
    return _pool


async def get_db() -> asyncpg.Connection:
    """Yield a single connection for the duration of one request.

    The reset is session-scoped too, so it clears the claim rather than
    hiding it inside its own transaction.
    """
    pool = await get_db_pool()
    if pool is None:
        raise RuntimeError("database pool is not configured")
    async with pool.acquire() as conn:
        try:
            yield conn
        finally:
            await reset_connection(conn)


async def close_db_pool() -> None:
    """Tear down the pool. Registered on app shutdown."""
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


async def set_user(conn: asyncpg.Connection, user_id: str) -> None:
    """Put the connection into the authenticated role with the user's claim.

    Must run before any RLS-gated query. `set_config` accepts a parameterised
    value; `SET request.jwt.claim.sub = $1` does not.

    The flag is `false`, session scope. Each `conn.execute` is its own
    transaction under asyncpg's default autocommit, so a local-scoped setting
    would commit and vanish before the next statement, leaving `auth.uid()`
    NULL and every RLS policy denying. The claim survives for the connection's
    lifetime and is cleared when the connection returns to the pool.
    """
    await conn.execute(
        "SELECT set_config('role', 'authenticated', false),"
        " set_config('request.jwt.claim.sub', $1, false)",
        user_id,
    )


async def reset_connection(conn: asyncpg.Connection) -> None:
    """Return a connection to the login role with no request claim.

    One statement so the role reset and the claim reset commit or roll back
    together; two autocommit statements could leak the previous request's
    role or claim if the connection died between them.
    """
    await conn.execute(
        "SELECT set_config('role', NULL, false),"
        " set_config('request.jwt.claim.sub', NULL, false)"
    )


__all__ = ["close_db_pool", "get_db", "get_db_pool", "reset_connection", "set_user"]
