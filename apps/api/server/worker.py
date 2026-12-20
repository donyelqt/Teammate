"""Worker entrypoint.

Exposes the FastAPI app as the Cloudflare ``Default`` entrypoint.

The pywrangler/wrangler bundle places the entry's directory contents at the
bundle root, so the app may be importable either as the ``server`` package
(local run, and bundles that preserve the package) or as a top-level ``main``
module (flattened bundle). Try the package form first, then the flattened
form, so the entrypoint works in both.
"""

from workers import asgi

try:  # pragma: no cover - depends on the bundle layout
    from server.main import app
except ImportError:  # pragma: no cover - flattened bundle
    from main import app  # type: ignore[no-redef,import-not-found]

@app.get("/_dbg/jwks")
async def _dbg_jwks() -> dict:
    import urllib.request

    url = f"{get_settings().supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            body = r.read(200)
            return {"ok": True, "status": r.status, "head": body[:80].decode("utf-8", "ignore")}
    except Exception as exc:
        return {"ok": False, "err": f"{type(exc).__name__}: {exc}", "url": url}


Default = asgi.entrypoint(app)
