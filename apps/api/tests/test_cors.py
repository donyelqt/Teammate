"""CORS behavior for browser origins calling the API.

The web app runs on its own origin and sends an Authorization header, so the
browser preflights every API call. These tests drive the app over HTTP/ASGI
and assert what the browser observes: preflight approval, actual-response
headers, rejection of unknown origins, and Worker env configuration.
"""

from __future__ import annotations

from collections.abc import MutableMapping
from typing import Any

import httpx
import pytest

from server.main import app

WEB_ORIGIN = "http://localhost:3000"
CARDS_PATH = "/api/v1/boards/eeeeeeee-9999-9999-9999-999999999999/cards"


@pytest.fixture(autouse=True)
def _default_cors_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TEAMMATE_CORS_ORIGINS", raising=False)


async def _preflight(
    origin: str,
    *,
    method: str = "GET",
    request_headers: str | None = None,
) -> httpx.Response:
    headers = {
        "Origin": origin,
        "Access-Control-Request-Method": method,
    }
    if request_headers is not None:
        headers["Access-Control-Request-Headers"] = request_headers
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://api.test") as ac:
        return await ac.options(CARDS_PATH, headers=headers)


@pytest.mark.parametrize(
    ("method", "request_headers"),
    [
        ("GET", "authorization"),
        ("POST", "authorization, content-type"),
        ("PATCH", "authorization, content-type"),
        ("PUT", "authorization, content-type"),
        ("DELETE", "authorization"),
    ],
)
async def test_preflight_allows_web_client_methods(method: str, request_headers: str) -> None:
    response = await _preflight(
        WEB_ORIGIN,
        method=method,
        request_headers=request_headers,
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
    allowed_methods = {
        item.strip() for item in response.headers["access-control-allow-methods"].split(",")
    }
    assert method in allowed_methods
    allowed_headers = {
        item.strip().lower() for item in response.headers["access-control-allow-headers"].split(",")
    }
    for requested in request_headers.split(","):
        assert requested.strip().lower() in allowed_headers


async def test_preflight_rejects_unknown_origin() -> None:
    response = await _preflight(
        "https://evil.example",
        request_headers="authorization",
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


async def test_actual_responses_include_cors_header_for_allowed_origin() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://api.test") as ac:
        ok = await ac.get("/openapi.json", headers={"Origin": WEB_ORIGIN})
        unauthorized = await ac.get(CARDS_PATH, headers={"Origin": WEB_ORIGIN})

    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == WEB_ORIGIN
    # The browser must be able to read errors so the client surfaces the real
    # status instead of a generic fetch failure.
    assert unauthorized.status_code == 401
    assert unauthorized.headers["access-control-allow-origin"] == WEB_ORIGIN


async def test_env_override_controls_allowed_origins(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(
        "TEAMMATE_CORS_ORIGINS",
        "https://web.example.com/, https://preview.example.com",
    )

    allowed = await _preflight("https://web.example.com")
    blocked = await _preflight(WEB_ORIGIN)

    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "https://web.example.com"
    assert blocked.status_code == 400


async def test_empty_env_var_keeps_local_origins(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TEAMMATE_CORS_ORIGINS", "")

    response = await _preflight(WEB_ORIGIN)

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN


async def _preflight_with_worker_env(
    origin: str, env: dict[str, str]
) -> tuple[int, dict[str, str]]:
    messages: list[MutableMapping[str, Any]] = []
    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "OPTIONS",
        "scheme": "http",
        "path": CARDS_PATH,
        "raw_path": CARDS_PATH.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": [
            (b"host", b"api.test"),
            (b"origin", origin.encode("ascii")),
            (b"access-control-request-method", b"GET"),
            (b"access-control-request-headers", b"authorization"),
        ],
        "client": ("127.0.0.1", 12345),
        "server": ("api.test", 80),
        "env": env,
    }
    request_sent = False

    async def receive() -> dict[str, Any]:
        nonlocal request_sent
        if not request_sent:
            request_sent = True
            return {"type": "http.request", "body": b"", "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message: MutableMapping[str, Any]) -> None:
        messages.append(message)

    await app(scope, receive, send)

    start = next(m for m in messages if m["type"] == "http.response.start")
    headers = {
        key.decode("latin-1").lower(): value.decode("latin-1") for key, value in start["headers"]
    }
    return int(start["status"]), headers


async def test_worker_env_origins_take_precedence_over_process_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TEAMMATE_CORS_ORIGINS", "https://env.example.com")
    env = {"TEAMMATE_CORS_ORIGINS": "https://worker.example.com"}

    allowed_status, allowed_headers = await _preflight_with_worker_env(
        "https://worker.example.com", env
    )
    blocked_status, blocked_headers = await _preflight_with_worker_env(
        "https://env.example.com", env
    )

    assert allowed_status == 200
    assert allowed_headers["access-control-allow-origin"] == "https://worker.example.com"
    assert blocked_status == 400
    assert "access-control-allow-origin" not in blocked_headers
