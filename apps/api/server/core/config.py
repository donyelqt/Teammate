import os
from collections.abc import Mapping
from contextvars import ContextVar, Token
from functools import lru_cache
from typing import Any

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# The Worker exposes config/secrets on the request ``env`` object, which is not
# in ``os.environ``. A middleware copies that mapping here so ``get_settings``
# can read it; local/test runs leave it unset and fall back to ``os.environ``.
_request_env: ContextVar[Mapping[str, Any] | None] = ContextVar("request_env", default=None)


def set_request_env(env: Mapping[str, Any] | None) -> Token[Any]:
    """Bind the current request's env mapping (Worker secrets) for the request."""
    return _request_env.set(env or None)


def reset_request_env(token: Token[Any]) -> None:
    _request_env.reset(token)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="TEAMMATE_", extra="ignore")

    log_level: str = Field(default="INFO")
    database_url: str = Field(default="")
    supabase_url: str = Field(default="")
    # HS256 shared secret, optional (local fallback for HS256-issued tokens).
    # Cloud with ES256/RS256 verifies via the JWKS and doesn't need this.
    supabase_jwt_secret: str = Field(
        default="",
        description="Optional HS256 shared secret for local fallback.",
    )
    # Audience expected in Supabase access tokens. Supabase issues access
    # tokens with aud="authenticated"; defaults to that. Set empty to skip
    # audience validation (not recommended).
    supabase_jwt_audience: str = Field(
        default="authenticated",
        description="Expected aud claim in Supabase access tokens.",
    )


def _settings_from_mapping(mapping: Any) -> Settings:
    """Build Settings from an explicit mapping (the Worker ``env``).

    Only ``TEAMMATE_*`` keys are considered; everything else is ignored so the
    raw env object (bindings, etc.) can be passed through unchanged. The Worker
    ``env`` is mapping-like but not guaranteed to expose ``items()``, so fall
    back to ``dict()`` when needed.
    """

    prefix = Settings.model_config.get("env_prefix", "TEAMMATE_")
    try:
        items = mapping.items()  # type: ignore[union-attr]
    except AttributeError:
        items = dict(mapping).items()  # type: ignore[arg-type]
    values = {str(k)[len(prefix) :].lower(): v for k, v in items if str(k).startswith(prefix)}
    # Merge with os.environ so any non-Worker overrides still apply.
    for k, v in os.environ.items():
        if k.startswith(prefix):
            values.setdefault(k[len(prefix) :].lower(), v)
    return Settings(**values)


@lru_cache
def get_settings() -> Settings:
    # In the Worker, secrets arrive via the request env (not os.environ). Prefer
    # that when present (cached: secrets are static per deployment); otherwise
    # use the cached process-env settings so tests that monkeypatch os.environ
    # and call cache_clear() keep working.
    mapping = _request_env.get()
    settings = _settings_from_mapping(mapping) if mapping is not None else Settings()
    if not settings.supabase_url and not settings.supabase_jwt_secret:
        raise RuntimeError(
            "TEAMMATE_SUPABASE_URL (and/or TEAMMATE_SUPABASE_JWT_SECRET) "
            "is not set. Refusing to fall back to defaults."
        )
    return settings
