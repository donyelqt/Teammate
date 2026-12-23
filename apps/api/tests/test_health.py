"""Contract tests for the health endpoint.

Named for the observable behavior: a process that is up answers 200 with a
status body. If ASGI routing breaks, this is the surface that catches it before
the Worker deploy does.
"""

from fastapi.testclient import TestClient

from server.main import app

client = TestClient(app)


def test_health_returns_ok(monkeypatch) -> None:
    # Deterministic: stub the realtime probe so the ok-path test doesn't depend
    # on a live Supabase Realtime in the test env.
    from server.core import health as health_module

    async def _up():
        return "up"

    async def _db_up(request):
        return None

    monkeypatch.setattr(health_module, "_probe_realtime", _up)
    monkeypatch.setattr(health_module, "ping_db", _db_up)
    response = client.get("/health")

    body = response.json()
    assert body["version"] == "0.1.0"
    assert body["checks"]["realtime"] == "up"
    assert body["status"] == "ok"
    assert response.status_code == 200


def test_health_realtime_is_not_hardcoded(monkeypatch) -> None:
    # O7: realtime must reflect actual reachability, not a hardcoded "up".
    # With no supabase_url configured it is "configured" (unverifiable here),
    # not a false "up".
    from server.core import health as health_module

    monkeypatch.setattr(health_module, "ping_db", _fake_up)
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "")
    health_module.get_settings.cache_clear()
    response = client.get("/health")
    assert response.json()["checks"]["realtime"] == "configured"


async def _fake_up(request):
    return None


def test_health_realtime_down_when_probe_fails(monkeypatch) -> None:
    # O7: a configured-but-unreachable realtime probe must report "down" and
    # flip the overall status to 503, not a hardcoded "up".
    from server.core import health as health_module

    async def _db_up(request):
        return None

    async def _rt_down():
        return "down"

    monkeypatch.setattr(health_module, "ping_db", _db_up)
    monkeypatch.setattr(health_module, "_probe_realtime", _rt_down)
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json()["checks"]["realtime"] == "down"
    assert response.json()["status"] == "down"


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
