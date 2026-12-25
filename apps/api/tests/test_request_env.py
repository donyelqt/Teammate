"""Request-env middleware isolation tests.

The Worker exposes secrets on the ASGI request scope, not in ``os.environ``.
The middleware must expose every declared setting to the request and must not
leak request env into process state or into the next request.
"""

from __future__ import annotations

import os
from collections.abc import Generator
from typing import Any

import pytest

from server.core.config import get_settings
from server.main import RequestEnvMiddleware


@pytest.fixture(autouse=True)
def _clear_settings_cache() -> Generator[None]:
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


async def _invoke(env: dict[str, str], observed: list[Any]) -> None:
    async def inner(scope: Any, receive: Any, send: Any) -> None:
        observed.append(get_settings())
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: Any) -> None:
        pass

    scope = {"type": "http", "method": "GET", "path": "/", "headers": [], "env": env}
    await RequestEnvMiddleware(inner)(scope, receive, send)


async def test_request_env_middleware_exposes_all_fields_without_mutating_process_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://process.supabase.co")
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", "process-secret")
    monkeypatch.setenv("TEAMMATE_ALLOW_HS256", "0")
    monkeypatch.setenv("TEAMMATE_LOG_LEVEL", "WARNING")
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_ISSUER", "https://process-issuer.example")
    before = dict(os.environ)

    observed: list[Any] = []
    await _invoke(
        {
            "TEAMMATE_SUPABASE_URL": "https://worker.supabase.co",
            "TEAMMATE_SUPABASE_JWT_SECRET": "worker-secret",
            "TEAMMATE_ALLOW_HS256": "1",
            "TEAMMATE_LOG_LEVEL": "DEBUG",
            "TEAMMATE_SUPABASE_JWT_ISSUER": "https://worker-issuer.example",
        },
        observed,
    )

    settings = observed[0]
    assert settings.supabase_url == "https://worker.supabase.co"
    assert settings.supabase_jwt_secret == "worker-secret"
    assert settings.allow_hs256 is True
    assert settings.log_level == "DEBUG"
    assert settings.supabase_jwt_issuer == "https://worker-issuer.example"
    assert dict(os.environ) == before


async def test_request_env_middleware_resets_context_after_request(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", "https://process.supabase.co")
    monkeypatch.setenv("TEAMMATE_SUPABASE_JWT_SECRET", "process-secret")
    monkeypatch.setenv("TEAMMATE_LOG_LEVEL", "WARNING")

    observed: list[Any] = []
    await _invoke(
        {
            "TEAMMATE_SUPABASE_URL": "https://worker.supabase.co",
            "TEAMMATE_SUPABASE_JWT_SECRET": "worker-secret",
            "TEAMMATE_LOG_LEVEL": "DEBUG",
        },
        observed,
    )
    assert observed[0].log_level == "DEBUG"

    get_settings.cache_clear()
    outside = get_settings()
    assert outside.supabase_url == "https://process.supabase.co"
    assert outside.supabase_jwt_secret == "process-secret"
    assert outside.log_level == "WARNING"
