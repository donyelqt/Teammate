"""FastAPI application entrypoint.

Routers are mounted under `/api/v1`. The database pool is opened lazily on
first request and closed on shutdown.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.types import ASGIApp, Receive, Scope, Send

from .core.config import reset_request_env, set_request_env
from .core.db import close_db_pool
from .core.health import router as health_router
from .core.logging import RequestIDMiddleware, setup_logging
from .routers import activity, boards, cards, comments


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
    yield
    await close_db_pool()


app = FastAPI(
    title="Teammate API",
    version="0.1.0",
    lifespan=lifespan,
)

@app.exception_handler(Exception)
async def _unhandled(request, exc):
    import traceback
    from fastapi.responses import JSONResponse
    return JSONResponse(
        status_code=500,
        content={"detail": f"{type(exc).__name__}: {exc}", "tb": traceback.format_exc()[-1200:]},
    )


@app.get("/_dbg/fetch")
async def _dbg_fetch():
    import json
    probes = {}
    for name in ["fetch"]:
        probes[name] = "defined" if name in globals() else "undefined-in-globals"
    try:
        import js
        for label, expr in [
            ("js_globalThis_fetch", "js.globalThis.fetch"),
            ("js_globalThis_bracket", "js.globalThis['fetch']"),
            ("js_self_fetch", "js.self.fetch"),
            ("js_global_fetch", "js.global.fetch"),
        ]:
            try:
                probes[label] = type(eval(expr)).__name__
            except Exception as e:
                probes[label] = f"err:{type(e).__name__}"
    except Exception as e:
        probes["js_import_err"] = str(e)
    try:
        probes["self_fetch"] = type(self.__class__).__name__ if "self" in globals() else "no-self"
    except Exception:
        pass
    return json.dumps(probes)


app.include_router(boards.router, prefix="/api/v1", tags=["boards"])
app.include_router(cards.router, prefix="/api/v1", tags=["cards"])
app.include_router(comments.router, prefix="/api/v1", tags=["comments"])
app.include_router(activity.router, prefix="/api/v1", tags=["activity"])
app.include_router(health_router)

app.add_middleware(RequestIDMiddleware)
app.add_middleware(RequestEnvMiddleware)
