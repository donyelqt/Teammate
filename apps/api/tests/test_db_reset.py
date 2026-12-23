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


# --- O5: direct connections should enforce verified TLS for remote hosts ---

import ssl as _ssl  # noqa: E402

from server.core.db import _parse_direct_url  # noqa: E402


def _is_verified_ssl_context(conn) -> bool:
    ctx = getattr(conn, "_ssl", None) or getattr(conn, "ssl", None)
    # pg8000 exposes the ssl context; detect verification by its verify mode.
    ctx = getattr(conn, "ssl_context", None) or ctx
    if ctx is None:
        return False
    verify = getattr(ctx, "verify_mode", None)
    return verify is not None and verify != _ssl.CERT_NONE


def test_direct_url_remote_uses_verified_tls(monkeypatch) -> None:
    # O5: a remote Postgres host should get a certificate-verifying TLS context
    # by default, not an unverified/plain connection.
    captured = {}

    def _fake_connect(**kwargs):
        captured.update(kwargs)
        return object()  # stand-in connection

    monkeypatch.setattr("server.core.db.pg8000.connect", _fake_connect)
    _parse_direct_url("postgresql://u:p@db.example.com:5432/postgres")
    ctx = captured.get("ssl_context")
    assert ctx is not None, "remote direct connection should pass an ssl_context"
    assert ctx.verify_mode != _ssl.CERT_NONE, "TLS must verify the certificate"


def test_direct_url_localhost_can_be_plain(monkeypatch) -> None:
    # Local dev (loopback) shouldn't force TLS.
    captured = {}

    def _fake_connect(**kwargs):
        captured.update(kwargs)
        return object()

    monkeypatch.setattr("server.core.db.pg8000.connect", _fake_connect)
    _parse_direct_url("postgresql://u:p@127.0.0.1:5432/postgres")
    # Either no ssl_context (plain local) or an unverified one is acceptable.
    ctx = captured.get("ssl_context")
    assert ctx is None or ctx.verify_mode == _ssl.CERT_NONE


def test_is_write_read_is_not_write() -> None:
    assert _is_write("WITH x AS (SELECT id FROM cards) SELECT * FROM x") is False
    assert _is_write("SELECT 1") is False
