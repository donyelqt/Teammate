"""Red-capable tests: set_user and the connection reset are single statements.

Under autocommit each conn.execute is its own transaction, so the old
two-statement reset could leak (role reset committed, claim reset lost)
if the connection died between them.
"""

from __future__ import annotations

from typing import Any

from server.core.db import set_user


class FakeConn:
    def __init__(self) -> None:
        self.calls: list[str] = []

    async def execute(self, query: str, *args: Any, **kwargs: Any) -> Any:
        self.calls.append(query)
        return None


async def test_set_user_is_a_single_statement() -> None:
    conn = FakeConn()
    await set_user(conn, "531eadaa-47b5-4b1e-9d77-30568165b879")
    assert len(conn.calls) == 1, f"expected 1 execute, got {len(conn.calls)}"


async def test_reset_is_a_single_statement() -> None:
    from server.core.db import reset_connection

    conn = FakeConn()
    await reset_connection(conn)
    assert len(conn.calls) == 1, f"expected 1 execute, got {len(conn.calls)}"
