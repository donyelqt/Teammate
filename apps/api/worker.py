"""Cloudflare Worker entrypoint (project-root module).

Exposes the FastAPI app in ``server.main`` as the ``Default`` entrypoint. The
entry lives at the project root so the bundle preserves the ``server`` package
(and its relative imports) rather than flattening it.
"""

from workers import asgi

from server.main import app

Default = asgi.entrypoint(app)
