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

Default = asgi.entrypoint(app)
