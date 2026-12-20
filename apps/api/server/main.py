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
    yield
    await close_db_pool()


app = FastAPI(
    title="Teammate API",
    version="0.1.0",
    lifespan=lifespan,
)

@app.get("/_dbg/jsfetch2")
async def _dbg_jsfetch2() -> dict:
    # Test 1: trivial js fetch (non-supabase) awaited
    try:
        import js
        r = await js.globalThis.fetch("https://example.com", {"method": "HEAD"})
        t1 = {"ok": True, "status": r.status}
    except Exception as exc:
        t1 = {"ok": False, "err": f"{type(exc).__name__}: {exc}"}
    # Test 2: fetch without awaiting (just create the promise)
    try:
        import js as _js
        p = _js.globalThis.fetch("https://example.com", {"method": "HEAD"})
        t2 = {"created": True, "is_promise": hasattr(p, "__await__") or str(type(p))}
    except Exception as exc:
        t2 = {"err": f"{type(exc).__name__}: {exc}"}
    # Test 3: fetch the actual Supabase JWKS and parse json
    try:
        import js as _js
        jwks_url = "https://rqolfxohhzjozyfityvd.supabase.co/auth/v1/.well-known/jwks.json"
        r3 = await _js.globalThis.fetch(jwks_url, {"headers": {"accept": "application/json"}})
        status3 = r3.status
        try:
            data3 = await r3.json()
            n3 = len(data3.get("keys", []))
        except Exception as e2:
            n3 = f"json_err:{type(e2).__name__}"
        t3 = {"ok": True, "status": status3, "n_keys": n3}
    except Exception as exc:
        t3 = {"ok": False, "err": f"{type(exc).__name__}: {exc}"}
    return {"trivial_awaited": t1, "no_await": t2, "supabase_jwks": t3}


app.include_router(boards.router, prefix="/api/v1", tags=["boards"])
app.include_router(cards.router, prefix="/api/v1", tags=["cards"])
app.include_router(comments.router, prefix="/api/v1", tags=["comments"])
app.include_router(activity.router, prefix="/api/v1", tags=["activity"])
app.include_router(health_router)

app.add_middleware(RequestIDMiddleware)
app.add_middleware(RequestEnvMiddleware)
