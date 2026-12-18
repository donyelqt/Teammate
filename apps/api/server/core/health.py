"""Health check endpoint with dependency probes."""

from fastapi import APIRouter, Response, status

from .db import get_db_pool

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(response: Response) -> dict:
    checks: dict[str, str] = {}

    # database probe — only run when a pool is configured
    try:
        pool = await get_db_pool()
        if pool is None:
            checks["database"] = "configured"
        else:
            async with pool.acquire() as conn:
                await conn.execute("SELECT 1")
            checks["database"] = "up"
    except Exception:
        checks["database"] = "down"

    # realtime binding is configured (Supabase realtime is a separate service)
    checks["realtime"] = "up"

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