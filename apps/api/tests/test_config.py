"""Settings must not carry a default JWT secret, and must be configurable
for the JWKS path (URL only) or the HS256 path (secret only).

A missing both must fail loudly rather than fall back to a forgeable
constant that is public in the repository.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

KEY = "TEAMMATE_SUPABASE_JWT_SECRET"
URL = "TEAMMATE_SUPABASE_URL"


def test_missing_both_fails_loudly() -> None:
    """With neither the URL nor the HS256 secret, refuse to start."""
    from server.core.config import get_settings

    with pytest.MonkeyPatch.context() as mp:
        mp.delenv(URL, raising=False)
        mp.delenv(KEY, raising=False)
        get_settings.cache_clear()
        try:
            with pytest.raises(RuntimeError):
                get_settings()
        finally:
            get_settings.cache_clear()


def test_supabase_url_alone_is_valid_for_jwks() -> None:
    """JWKS path needs only the URL; the HS256 secret is optional."""
    from server.core.config import get_settings

    with pytest.MonkeyPatch.context() as mp:
        mp.delenv(KEY, raising=False)
        mp.setenv(URL, "https://example.supabase.co")
        get_settings.cache_clear()
        try:
            s = get_settings()
            assert s.supabase_url == "https://example.supabase.co"
            assert s.supabase_jwt_secret == ""
        finally:
            get_settings.cache_clear()


def test_jwt_secret_default_is_empty_and_refused() -> None:
    """The HS256 sentinel default must stay empty so a missing secret fails loudly."""
    source = Path("server/core/config.py").read_text(encoding="utf-8")
    secret_field = re.search(r"supabase_jwt_secret:[^=]*=\s*Field\((.*?)\)\n\n", source, re.DOTALL)
    assert secret_field is not None
    body = secret_field.group(1)
    assert re.search(r'default\s*=\s*""', body), body
