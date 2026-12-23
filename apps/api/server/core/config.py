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
    # Expected issuer (iss) claim for JWTs. Defaults to supabase_url; set empty
    # to skip issuer validation. Tokens must carry iss == this value when set.
    supabase_jwt_issuer: str = Field(
        default="",
        description="Expected JWT issuer claim; defaults to TEAMMATE_SUPABASE_URL.",
    )
    # Opt-in for HS256 shared-secret verification. When False (default), HS256
    # tokens are rejected even if a secret is configured, so an asymmetric
    # (JWKS) deployment cannot accept a forged HS256 token. Local dev that
    # issues HS256 tokens must set TEAMMATE_ALLOW_HS256=1.
    allow_hs256: bool = Field(
        default=False,
        description="Opt-in to HS256 shared-secret token verification (local dev).",
    )


def _settings_from_mapping(mapping: Any) -> Settings:
    """Build Settings from the Worker ``env`` or an explicit mapping.

    The Worker ``env`` is a wrapper object that may not expose ``items()`` or
    support iteration; a plain dict does. Read the known ``TEAMMATE_*`` keys
    accordingly, falling back to ``getattr``/indexing for wrapper objects, and
    omit missing keys so pydantic applies defaults. Merge in ``os.environ`` so
    local/test runs still work.
    """

    prefix = Settings.model_config.get("env_prefix", "TEAMMATE_")
    known = (
        "DATABASE_URL",
        "SUPABASE_URL",
        "SUPABASE_JWT_SECRET",
        "SUPABASE_JWT_AUDIENCE",
    )
    full_keys = [prefix + k for k in known]

    def _read(key: str) -> Any:
        try:
            items = mapping.items()  # type: ignore[union-attr]
        except (AttributeError, TypeError):
            items = None
        if items is not None:
            for k, v in items:
                if str(k) == key:
                    return v
            return None
        value = getattr(mapping, key, None)
        if value is None:
            try:
                value = mapping[key]  # type: ignore[index]
            except (TypeError, KeyError, AttributeError):
                value = None
        return value

    values = {k[len(prefix) :].lower(): v for k in full_keys if (v := _read(k)) is not None}
    # Merge with os.environ so non-Worker overrides still apply.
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
    # The request env holds Worker secrets when the runtime exposes them; otherwise
    # fall back to os.environ (local/test). Build through the merging helper so
    # either source is read, and never construct bare Settings() (which would
    # ignore Worker secrets present only on the Worker env).
    source: Mapping[str, Any] = mapping if mapping is not None else os.environ
    settings = _settings_from_mapping(source)
    if not settings.supabase_url and not settings.supabase_jwt_secret:
        raise RuntimeError(
            "TEAMMATE_SUPABASE_URL (and/or TEAMMATE_SUPABASE_JWT_SECRET) "
            "is not set. Refusing to fall back to defaults."
        )
    return settings
