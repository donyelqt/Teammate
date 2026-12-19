from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="TEAMMATE_", extra="ignore")

    log_level: str = Field(default="INFO")
    database_url: str = Field(default="")
    supabase_url: str = Field(default="")
    # HS256 shared secret, optional. Only needed for local setups that still
    # issue HS256 tokens; cloud with asymmetric (ES256/RS256) keys verifies via
    # the project JWKS and does not need this. Empty by default rather than a
    # forgeable constant.
    supabase_jwt_secret: str = Field(
        default="",
        description="Optional HS256 shared secret for local fallback.",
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
