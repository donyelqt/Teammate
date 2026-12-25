"""Tests for the Worker ASGI entrypoint.

Verifies that ``Default`` from ``server.worker`` is a callable that
routes HTTP requests through the FastAPI app, and that the
``/health`` endpoint returns a valid health contract.

The ``workers`` package depends on Pyodide/Cloudflare runtime modules
(``js``, ``_pyodide_entrypoint_helper``, ``_cloudflare_compat_flags``)
that are unavailable in a host venv. These are mocked at import time
so the entrypoint can be exercised in CI.
"""

from __future__ import annotations

import os
import sys
import threading
from collections.abc import Generator, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import MagicMock

import httpx
import pytest

from server.core import health as health_module
from server.core.config import get_settings


@pytest.fixture(autouse=True, scope="module")
def _mock_pyodide_modules() -> Generator[None]:
    """Provide stub modules for Pyodide/Cloudflare runtime dependencies."""
    saved = {
        k: sys.modules.get(k)
        for k in ("js", "_pyodide_entrypoint_helper", "_cloudflare_compat_flags")
    }
    for name in saved:
        sys.modules[name] = MagicMock()
    try:
        yield
    finally:
        for name, original in saved.items():
            if original is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = original


def _client() -> httpx.AsyncClient:
    from server.main import app

    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")


@pytest.fixture(autouse=True)
def _close_pool_after_test() -> Generator[None]:
    """Drop the process-wide pool so it is not left bound to this test's loop.

    The health endpoint builds a pool on first use. Leaving the global
    pointing at it hands later tests connections on an event loop that no
    longer runs, which is why pool tests reset the global themselves.
    """
    yield
    # per-request connections: nothing to reset


class _RealtimeStub:
    """Local HTTP stub for the Supabase Realtime health endpoint."""

    def __init__(self) -> None:
        self.status_code = 200
        stub = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                self.send_response(stub.status_code)
                self.end_headers()

            def log_message(self, *args: object) -> None:
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._server.server_port}"

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()


async def _httpx_realtime_status(url: str) -> int:
    async with httpx.AsyncClient(timeout=2.0) as client:
        response = await client.get(url)
    return response.status_code


@pytest.fixture
def realtime_stub(monkeypatch: pytest.MonkeyPatch) -> Iterator[_RealtimeStub]:
    # The host test mocks the Worker js bridge, so exercise the probe with httpx.
    stub = _RealtimeStub()
    monkeypatch.setenv("TEAMMATE_SUPABASE_URL", stub.url)
    monkeypatch.setattr(health_module, "_fetch_realtime_status", _httpx_realtime_status)
    # The health endpoint probes the real connection path, so point the app at
    # the same test database the router fixtures use.
    monkeypatch.setenv(
        "TEAMMATE_DATABASE_URL",
        os.environ.get(
            "TEAMMATE_DATABASE_URL",
            "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
        ),
    )
    get_settings.cache_clear()
    try:
        yield stub
    finally:
        stub.close()
        get_settings.cache_clear()


def test_default_is_callable() -> None:
    from server.worker import Default

    assert callable(Default), "Default must be callable"


@pytest.mark.asyncio
async def test_health_through_worker(realtime_stub: _RealtimeStub) -> None:
    async with _client() as client:
        response = await client.get("/health")

    assert response.status_code == 200, f"expected 200, got {response.status_code}"
    body = response.json()
    assert body["version"] == "0.1.0"
    assert body["checks"]["database"] == "up"
    assert body["checks"]["realtime"] == "up"
    assert body["status"] == "ok"


@pytest.mark.asyncio
async def test_health_returns_503_when_realtime_is_down(
    realtime_stub: _RealtimeStub,
) -> None:
    realtime_stub.status_code = 503

    async with _client() as client:
        response = await client.get("/health")

    assert response.status_code == 503
    body = response.json()
    assert body["checks"]["database"] == "up"
    assert body["checks"]["realtime"] == "down"
    assert body["status"] == "down"


@pytest.mark.asyncio
async def test_unknown_route_through_worker() -> None:
    async with _client() as client:
        response = await client.get("/does-not-exist")

    assert response.status_code == 404, f"expected 404, got {response.status_code}"
