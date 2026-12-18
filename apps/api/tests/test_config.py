"""Settings must not carry a default JWT secret.

A missing TEAMMATE_SUPABASE_JWT_SECRET must fail loudly rather than fall
back to a forgeable constant that is public in the repository.
"""

from __future__ import annotations

import pytest

KEY = "TEAMMATE_SUPABASE_JWT_SECRET"


def test_missing_secret_fails_loudly() -> None:
    from server.core.config import get_settings

    with pytest.MonkeyPatch.context() as mp:
        mp.delenv(KEY, raising=False)
        get_settings.cache_clear()
        try:
            with pytest.raises(RuntimeError):
                get_settings()
        finally:
            get_settings.cache_clear()
