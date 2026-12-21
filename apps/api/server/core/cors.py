"""CORS middleware for the browser frontend.

The web app runs on its own origin (localhost:3000 in dev, the deployed web
origin in production) and sends an Authorization header, so the browser
preflights every API call. Allowed origins come from TEAMMATE_CORS_ORIGINS
(comma-separated) on the Worker request env or os.environ, defaulting to the
local dev origins. Resolving per request keeps Worker vars (which arrive on the
request scope, not os.environ at import time) working.
"""

from __future__ import annotations

import os
from typing import Any

from starlette.middleware.cors import CORSMiddleware as StarletteCORSMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

DEFAULT_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)

ALLOWED_METHODS: tuple[str, ...] = (
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
)
ALLOWED_HEADERS: tuple[str, ...] = ("Authorization", "Content-Type", "Accept")
MAX_AGE_SECONDS = 600


def parse_cors_origins(raw: Any) -> tuple[str, ...]:
    """Parse a comma-separated origin list; empty/unset falls back to dev origins."""
    if raw is None:
        return DEFAULT_CORS_ORIGINS
    text = str(raw)
    origins = tuple(origin.strip().rstrip("/") for origin in text.split(",") if origin.strip())
    return origins or DEFAULT_CORS_ORIGINS


def _read_env(env: Any, key: str) -> Any:
    if env is None:
        return None
    try:
        items = env.items()
    except (AttributeError, TypeError):
        items = None
    if items is not None:
        for k, v in items:
            if str(k) == key:
                return v
        return None
    value = getattr(env, key, None)
    if value is None:
        try:
            value = env[key]
        except (TypeError, KeyError, AttributeError):
            value = None
    return value


def allowed_origins(scope: Scope) -> tuple[str, ...]:
    raw = _read_env(scope.get("env"), "TEAMMATE_CORS_ORIGINS")
    if raw is None:
        raw = os.environ.get("TEAMMATE_CORS_ORIGINS")
    return parse_cors_origins(raw)


class CORSMiddleware:
    """Starlette CORS with the allowlist resolved per request scope."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self._by_origins: dict[tuple[str, ...], StarletteCORSMiddleware] = {}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        origins = allowed_origins(scope)
        middleware = self._by_origins.get(origins)
        if middleware is None:
            middleware = StarletteCORSMiddleware(
                self.app,
                allow_origins=list(origins),
                allow_methods=list(ALLOWED_METHODS),
                allow_headers=list(ALLOWED_HEADERS),
                allow_credentials=False,
                max_age=MAX_AGE_SECONDS,
            )
            self._by_origins[origins] = middleware
        await middleware(scope, receive, send)


__all__ = [
    "ALLOWED_HEADERS",
    "ALLOWED_METHODS",
    "DEFAULT_CORS_ORIGINS",
    "MAX_AGE_SECONDS",
    "CORSMiddleware",
    "allowed_origins",
    "parse_cors_origins",
]
