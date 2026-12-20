"""FastAPI application entrypoint.

Routers are mounted under `/api/v1`. The database pool is opened lazily on
first request and closed on shutdown.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.types import ASGIApp, Receive, Scope, Send

from .core.config import reset_request_env, set_request_env
from .core.db import close_db_pool
from .core.health import router as health_router
from .core.logging import RequestIDMiddleware, setup_logging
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
    try:
        from .core import auth as _a
        await _a._ensure_jwks()
        log.warning("lifespan warm done")
    except Exception as exc:
        log.warning("lifespan warm failed: %s", exc)
    yield
    await close_db_pool()


app = FastAPI(
    title="Teammate API",
    version="0.1.0",
    lifespan=lifespan,
)

@app.get("/_dbg/jwks")
async def _dbg_jwks() -> dict:
    try:
        from .core import auth as _a
        jwks = await _a._ensure_jwks()
        return {"ok": True, "n_keys": len(jwks.get("keys", [])), "kids": [k.get("kid") for k in jwks.get("keys", [])][:5]}
    except Exception as exc:
        return {"ok": False, "err": f"{type(exc).__name__}: {exc}"}


app.include_router(boards.router, prefix="/api/v1", tags=["boards"])
app.include_router(cards.router, prefix="/api/v1", tags=["cards"])
app.include_router(comments.router, prefix="/api/v1", tags=["comments"])
app.include_router(activity.router, prefix="/api/v1", tags=["activity"])
app.include_router(health_router)

app.add_middleware(RequestIDMiddleware)
app.add_middleware(RequestEnvMiddleware)
