"""Contract tests for the health endpoint.

Named for the observable behavior: a process that is up answers 200 with a
status body. If ASGI routing breaks, this is the surface that catches it before
the Worker deploy does.
"""

from fastapi.testclient import TestClient

from server.main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    response = client.get("/health")

    body = response.json()
    assert body["version"] == "0.1.0"
    assert body["checks"]["realtime"] == "up"
    assert body["status"] == "ok"
    assert response.status_code == 200


def test_unknown_route_returns_404() -> None:
    response = client.get("/does-not-exist")

    assert response.status_code == 404


def test_unhealthy_check_returns_503(monkeypatch) -> None:
    """docs/DEPLOYMENT.md promises 503 when a check is down."""
    from server.core import health as health_module

    async def _down(request):
        raise RuntimeError("database unreachable")

    monkeypatch.setattr(health_module, "ping_db", _down)

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json()["status"] == "down"
    assert response.json()["checks"]["database"] == "down"
