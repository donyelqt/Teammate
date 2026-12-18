from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="TEAMMATE_", extra="ignore")

    log_level: str = Field(default="INFO")
    database_url: str = Field(default="")
    supabase_url: str = Field(default="")
    # Empty by default rather than a forgeable constant. get_settings refuses
    # to run without a real secret, so a missing variable fails startup.
    supabase_jwt_secret: str = Field(
        default="",
        description="HS256 secret Supabase signs JWTs with. Required at runtime.",
    )


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.supabase_jwt_secret:
        raise RuntimeError(
            "TEAMMATE_SUPABASE_JWT_SECRET is not set. "
            "Refusing to fall back to a default secret."
        )
    return settings
