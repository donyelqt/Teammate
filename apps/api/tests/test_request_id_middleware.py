"""Request-id middleware mounting tests.

`RequestIDMiddleware` lives in `server.core.logging` but was never added to
the FastAPI app, so root-handler log records never carried a request id.
"""

from __future__ import annotations

from server.core.logging import RequestIDMiddleware
from server.main import app


def test_request_id_middleware_is_mounted() -> None:
    mounted = [mw.cls for mw in app.user_middleware]
    assert RequestIDMiddleware in mounted
