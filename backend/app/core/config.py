import secrets
from functools import lru_cache

from pydantic import model_validator
from pydantic_settings import (
    BaseSettings,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)


class Settings(BaseSettings):
    app_env: str = "development"
    database_url: str = "sqlite:///./swachchhohat.db"
    mcp_database_url: str = ""
    secret_key: str = ""
    internal_api_key: str = ""
    demo_mode: bool = False
    access_token_expire_minutes: int = 60
    cors_origins: str = "http://localhost:5173"

    # Declared so that a populated .env file always validates. Unknown keys are
    # ignored rather than rejected: a stray variable must not stop the
    # backend from starting.
    db_pool_size: int = 2
    db_max_overflow: int = 0
    ollama_base_url: str = ""
    ollama_model: str = ""
    ollama_timeout_seconds: int = 20
    n8n_webhook_url: str = ""
    n8n_webhook_secret: str = ""
    evidence_s3_bucket: str = ""
    evidence_s3_endpoint_url: str = ""
    evidence_s3_region: str = "us-east-1"
    evidence_s3_access_key_id: str = ""
    evidence_s3_secret_access_key: str = ""
    sms_webhook_url: str = ""
    sms_webhook_secret: str = ""
    demo_password: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        # Most settings are read directly with os.getenv where they are used
        # (pool sizes, object storage, webhooks). Ignore the ones this class
        # does not model rather than failing to start.
        extra="ignore",
    )

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        """Real environment variables take precedence over the .env file.

        Without this ordering a developer's local .env silently overrides
        the test suite's own database configuration, and the tests run
        against the development database.
        """
        return (
            init_settings,
            env_settings,
            dotenv_settings,
            file_secret_settings,
        )

    @model_validator(mode="after")
    def validate_secret(self):
        if self.demo_mode and self.app_env != "development":
            raise ValueError("DEMO_MODE requires APP_ENV=development")
        if not self.secret_key:
            if self.app_env == "production":
                raise ValueError("SECRET_KEY must be configured in production")
            self.secret_key = secrets.token_urlsafe(32)
        if self.app_env == "production" and len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters in production")
        if self.app_env == "production" and self.database_url.startswith("sqlite"):
            raise ValueError("DATABASE_URL must use a persistent PostgreSQL database in production")
        if self.app_env == "production" and len(self.internal_api_key) < 32:
            raise ValueError("INTERNAL_API_KEY must be at least 32 characters in production")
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
