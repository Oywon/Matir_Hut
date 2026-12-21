import secrets
from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    database_url: str = "sqlite:///./swachchhohat.db"
    mcp_database_url: str = ""
    secret_key: str = ""
    internal_api_key: str = ""
    demo_mode: bool = False
    phone_as_login_id: bool = False
    access_token_expire_minutes: int = 60
    cors_origins: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        # Most settings are read directly with os.getenv where they are used
        # (pool sizes, object storage, webhooks). Ignore the ones this class
        # does not model rather than failing to start.
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_secret(self):
        if self.demo_mode and self.app_env != "development":
            raise ValueError("DEMO_MODE requires APP_ENV=development")
        if not self.secret_key:
            if self.app_env == "production":
                raise ValueError("SECRET_KEY must be configured in production")
            self.secret_key = secrets.token_urlsafe(48)
        if self.app_env == "production" and len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters in production")
        if self.app_env == "production" and len(self.internal_api_key) < 32:
            raise ValueError("INTERNAL_API_KEY must be at least 32 characters in production")
        if self.app_env == "production" and self.database_url.startswith("sqlite"):
            raise ValueError("DATABASE_URL must use a persistent PostgreSQL database in production")
        return self

    @property
    def demo_enabled(self) -> bool:
        return self.demo_mode and self.app_env == "development"

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

