"""Health check endpoint with dependency probes."""

from fastapi import APIRouter, Request, Response, status

from .config import get_settings
from .db import ping_db

router = APIRouter(tags=["health"])

_REALTIME_PROBE_TIMEOUT = 2.0


async def _fetch_realtime_status(url: str) -> int:
    """Return the realtime probe HTTP status code.

    Cloudflare Python Workers cannot run httpx's async timeout path (it
    schedules through Pyodide's event loop and can burn the Worker CPU limit),
    so use the Workers JS ``fetch`` with an ``AbortSignal.timeout`` there.
    Under CPython/uvicorn (local runs and tests) the ``js`` bridge is absent,
    so keep httpx's timeout.
    """
    try:
        import js  # type: ignore[import-not-found]
        from pyodide.ffi import to_js  # type: ignore[import-not-found]
    except ImportError:
        import httpx

        async with httpx.AsyncClient(timeout=_REALTIME_PROBE_TIMEOUT) as client:
            resp = await client.get(url)
        return resp.status_code

    signal = js.AbortSignal.timeout(int(_REALTIME_PROBE_TIMEOUT * 1000))
    options = to_js({"signal": signal}, dict_converter=js.Object.fromEntries)
    resp = await js.globalThis.fetch(url, options)
    return int(resp.status)


async def _probe_realtime() -> str:
    """Return the realtime check state.

    "up" when the Supabase Realtime health endpoint responds, "down" when it is
    configured but unreachable, "configured" when no Supabase URL is set (so it
    cannot be probed and is not claimed as up). Never a hardcoded "up".
    """
    try:
        supabase_url = get_settings().supabase_url
    except RuntimeError:
        # No Supabase configured; realtime cannot be probed and is not claimed up.
        return "configured"
    if not supabase_url:
        return "configured"
    url = f"{supabase_url.rstrip('/')}/realtime/health"
    try:
        status_code = await _fetch_realtime_status(url)
    except Exception:
        return "down"
    return "up" if status_code < 500 else "down"


@router.get("/health")
async def health(request: Request, response: Response) -> dict:
    checks: dict[str, str] = {}

    # database probe through the same connection path as real requests
    try:
        await ping_db(request)
        checks["database"] = "up"
    except Exception:
        checks["database"] = "down"

    # realtime probe: reflect actual reachability, not a hardcoded "up"
    checks["realtime"] = await _probe_realtime()

    overall = "ok" if all(v in ("up", "configured") for v in checks.values()) else "down"

    # docs/DEPLOYMENT.md promises 503 when a check is down.
    response.status_code = (
        status.HTTP_200_OK if overall == "ok" else status.HTTP_503_SERVICE_UNAVAILABLE
    )

    return {
        "status": overall,
        "version": "0.1.0",
        "checks": checks,
    }
