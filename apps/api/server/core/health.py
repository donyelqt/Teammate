"""Health check endpoint with dependency probes."""

import httpx
from fastapi import APIRouter, Request, Response, status

from .config import get_settings
from .db import ping_db

router = APIRouter(tags=["health"])

_REALTIME_PROBE_TIMEOUT = 2.0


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
        async with httpx.AsyncClient(timeout=_REALTIME_PROBE_TIMEOUT) as client:
            resp = await client.get(url)
        return "up" if resp.status_code < 500 else "down"
    except httpx.HTTPError:
        return "down"
    except Exception:
        return "down"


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
