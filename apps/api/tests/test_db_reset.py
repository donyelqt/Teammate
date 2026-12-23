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


# --- O6: _is_write must recognize writes behind a leading WITH (CTE) ---

from server.core.db import _is_write  # noqa: E402


def test_is_write_plain() -> None:
    assert _is_write("UPDATE cards SET title = 'x'") is True
    assert _is_write("insert into cards (title) values ('x')") is True
    assert _is_write("delete from cards") is True


def test_is_write_cte_insert() -> None:
    query = "WITH new AS (INSERT INTO cards (title) VALUES ('x') RETURNING id) SELECT * FROM new"
    assert _is_write(query) is True


def test_is_write_cte_update() -> None:
    query = (
        "WITH touched AS (SELECT id FROM cards) "
        "UPDATE cards SET title = 'x' FROM touched WHERE cards.id = touched.id"
    )
    assert _is_write(query) is True


def test_is_write_cte_delete() -> None:
    query = (
        "WITH doomed AS (SELECT id FROM cards WHERE archived_at IS NOT NULL) "
        "DELETE FROM cards USING doomed WHERE cards.id = doomed.id"
    )
    assert _is_write(query) is True


def test_is_write_read_is_not_write() -> None:
    assert _is_write("WITH x AS (SELECT id FROM cards) SELECT * FROM x") is False
    assert _is_write("SELECT 1") is False
