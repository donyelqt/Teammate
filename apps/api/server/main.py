"""FastAPI application entrypoint.

Routers are mounted under `/api/v1`. The database pool is opened lazily on
first request and closed on shutdown.
"""

import contextlib
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from starlette.types import ASGIApp, Receive, Scope, Send

from .core.config import get_settings, reset_request_env, set_request_env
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
                candidates: dict[str, object] = {}
                try:
                    for k, v in env.items():  # type: ignore[union-attr]
                        candidates[str(k)] = v
                except (AttributeError, TypeError):
                    pass
                # _EnvWrapper may not be dict-like; also read known keys directly.
                for key in (
                    "TEAMMATE_DATABASE_URL",
                    "TEAMMATE_SUPABASE_URL",
                    "TEAMMATE_SUPABASE_JWT_SECRET",
                ):
                    if key not in candidates:
                        with contextlib.suppress(AttributeError):
                            candidates[key] = getattr(env, key)
                for k, v in candidates.items():
                    if isinstance(k, str) and k.startswith("TEAMMATE_") and v is not None:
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
app.add_middleware(RequestEnvMiddleware)

app.include_router(boards.router, prefix="/api/v1", tags=["boards"])
app.include_router(cards.router, prefix="/api/v1", tags=["cards"])
app.include_router(comments.router, prefix="/api/v1", tags=["comments"])
app.include_router(activity.router, prefix="/api/v1", tags=["activity"])
app.include_router(health_router)


@app.get("/_diag/env")
async def _diag_env(request: Request) -> dict:
    """Temporary diagnostic: reveal how the Worker env exposes secrets."""
    env = request.scope.get("env")
    info: dict[str, object] = {"type": type(env).__name__ if env is not None else None}
    if env is not None:
        probe: dict[str, object] = {}
        for key in ("TEAMMATE_SUPABASE_URL", "TEAMMATE_DATABASE_URL"):
            entry: dict[str, object] = {}
            try:
                items = dict(env.items())  # type: ignore[attr-defined]
                entry["items_has"] = key in items
                entry["items_val"] = bool(items.get(key))
            except Exception as e:
                entry["items_err"] = type(e).__name__
            try:
                entry["get_val"] = bool(env.get(key))  # type: ignore[attr-defined]
            except Exception as e:
                entry["get_err"] = type(e).__name__
            try:
                entry["index_val"] = bool(env[key])  # type: ignore[index]
            except Exception as e:
                entry["index_err"] = type(e).__name__
            entry["attr"] = hasattr(env, key)
            probe[key] = entry
        try:
            info["keys"] = list(dict(env.keys()))[:30]  # type: ignore[attr-defined]
        except Exception as e:
            info["keys_err"] = type(e).__name__
        info["probe"] = probe
    try:
        s = get_settings()
        info["settings"] = {
            "supabase_url": bool(s.supabase_url),
            "database_url": bool(s.database_url),
        }
    except Exception as e:
        info["settings"] = {"error": str(e)[:160]}
    return info
