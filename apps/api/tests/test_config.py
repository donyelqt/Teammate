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


def test_settings_read_from_request_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """The Worker exposes secrets on the request env, not os.environ.

    Regression: get_settings() used to read os.environ only, so the Worker
    saw no TEAMMATE_SUPABASE_URL and raised at startup. With a request env
    present (simulating the Worker), settings must resolve from it even when
    the same keys are absent from os.environ.
    """
    from server.core.config import (
        get_settings,
        reset_request_env,
        set_request_env,
    )

    # Ensure the process env does NOT carry the keys, proving they must come
    # from the request env.
    monkeypatch.delenv(URL, raising=False)
    monkeypatch.delenv(KEY, raising=False)
    get_settings.cache_clear()

    token = set_request_env({URL: "https://worker.supabase.co", KEY: ""})
    try:
        settings = get_settings()
        assert settings.supabase_url == "https://worker.supabase.co"
    finally:
        reset_request_env(token)
        get_settings.cache_clear()


def test_settings_read_from_bridged_os_environ(monkeypatch: pytest.MonkeyPatch) -> None:
    """Secrets bridged into os.environ (the middleware bridge) must resolve.

    Regression: when the runtime does not expose secrets as the request env
    (scope["env"] is None) and the middleware only has them on the Worker env,
    get_settings() constructed a bare Settings() that read neither the request
    env nor os.environ, so the guard fired. Settings must resolve from
    os.environ in that case.
    """
    from server.core.config import get_settings

    monkeypatch.delenv(URL, raising=False)
    monkeypatch.delenv(KEY, raising=False)
    # Simulate the middleware bridging the Worker env into os.environ.
    monkeypatch.setenv(URL, "https://bridged.supabase.co")
    monkeypatch.setenv(KEY, "")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.supabase_url == "https://bridged.supabase.co"
    finally:
        get_settings.cache_clear()
