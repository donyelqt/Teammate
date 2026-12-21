"""FastAPI application entrypoint.

Routers are mounted under `/api/v1`. The database pool is opened lazily on
first request and closed on shutdown.
"""

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from starlette.types import ASGIApp, Receive, Scope, Send

from .core.config import _request_env, get_settings, reset_request_env, set_request_env
from .core.db import close_db_pool
from .core.health import router as health_router
from .core.logging import setup_logging
from .routers import activity, boards, cards, comments

log = logging.getLogger("teammate.main")


class RequestEnvMiddleware:
    """Expose the Worker ``env`` (secrets) to the app via a contextvar.

    Cloudflare secrets live on the request ``env``, not ``os.environ``, so the
    settings reader needs them here. Local/test runs have no ``env`` and fall
    back to ``os.environ``.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            env = scope.get("env")
            # Bridge the Worker env/secrets into os.environ so settings (and any
            # code reading os.environ) see them regardless of whether the ASGI
            # layer exposes them as scope["env"] or not. Secrets are static per
            # deployment, so this is safe to repeat per request.
            if env is not None:
                try:
                    items = env.items()  # type: ignore[union-attr]
                except (AttributeError, TypeError):
                    items = [
                        (k, getattr(env, k))
                        for k in dir(env)
                        if not k.startswith("_") and hasattr(env, k)
                    ]
                for k, v in items:
                    if isinstance(k, str) and k.startswith("TEAMMATE_"):
                        os.environ[k] = v  # type: ignore[assignment]
            token = set_request_env(env)
            try:
                await self.app(scope, receive, send)
            finally:
                reset_request_env(token)
        else:
            await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    setup_logging()
    yield
    await close_db_pool()


app = FastAPI(
    title="Teammate API",
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(boards.router, prefix="/api/v1", tags=["boards"])
app.include_router(cards.router, prefix="/api/v1", tags=["cards"])
app.include_router(comments.router, prefix="/api/v1", tags=["comments"])
app.include_router(activity.router, prefix="/api/v1", tags=["activity"])
app.include_router(health_router)


@app.get("/_diag/env")
async def _diag_env(request: Request) -> dict:
    """Temporary diagnostic: reveal what the Worker env and middleware see."""
    env = request.scope.get("env")
    keys = []
    if env is not None:
        try:
            keys = [str(k) for k in env]
        except AttributeError:
            keys = [k for k in dir(env) if not k.startswith("_")]
    has_ctx = _request_env.get() is not None
    try:
        s = get_settings()
        resolved: dict[str, object] = {
            "supabase_url": bool(s.supabase_url),
            "database_url": bool(s.database_url),
        }
    except Exception as e:
        resolved = {"error": str(e)[:200]}
    return {
        "scope_env_is_none": env is None,
        "scope_env_keys_sample": keys[:20],
        "has_request_env_contextvar": has_ctx,
        "os_environ_teammate_keys": sorted(k for k in os.environ if k.startswith("TEAMMATE_")),
        "settings_resolved": resolved,
    }
