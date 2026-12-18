"""Settings must not carry a default JWT secret.

A missing TEAMMATE_SUPABASE_JWT_SECRET must fail loudly rather than fall
back to a forgeable constant that is public in the repository.
"""

from __future__ import annotations

import re
from pathlib import Path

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


def test_jwt_secret_default_is_empty_and_refused() -> None:
    """The sentinel default must stay empty so a missing secret fails loudly."""
    source = Path("server/core/config.py").read_text(encoding="utf-8")
    secret_field = re.search(r"supabase_jwt_secret:[^=]*=\s*Field\((.*?)\)\n\n", source, re.DOTALL)
    assert secret_field is not None
    body = secret_field.group(1)
    assert re.search(r'default\s*=\s*""', body), body
    assert "at-least-32" not in source and "super-secret" not in source
