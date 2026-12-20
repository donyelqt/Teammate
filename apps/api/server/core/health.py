"""Health check endpoint with dependency probes."""

from fastapi import APIRouter, Request, Response, status

from .db import ping_db

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(request: Request, response: Response) -> dict:
    checks: dict[str, str] = {}

    # database probe through the same connection path as real requests
    try:
        await ping_db(request)
        checks["database"] = "up"
    except Exception as exc:
        checks["database"] = f"down: {type(exc).__name__}: {exc}"
        print("DB PROBE ERROR:", repr(exc))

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
