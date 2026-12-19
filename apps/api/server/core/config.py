from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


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


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.supabase_url and not settings.supabase_jwt_secret:
        raise RuntimeError(
            "TEAMMATE_SUPABASE_URL (and/or TEAMMATE_SUPABASE_JWT_SECRET) "
            "is not set. Refusing to fall back to defaults."
        )
    return settings
