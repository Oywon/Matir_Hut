import secrets
from typing import Literal
from urllib.parse import urlsplit
from functools import lru_cache

from pydantic import Field, PrivateAttr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    env: Literal["dev", "demo", "staging", "production"] | None = None
    app_env: Literal["development", "dev", "demo", "staging", "production"] | None = None
    mcp_database_url: str = ""
    debug: bool = False
    demo_mode: bool = False
    brand_name_bn: str = "মাটির হাট"
    brand_name_en: str = "Matir Hat"
    brand_tagline_bn: str = "ন্যায্য দাম, স্বচ্ছ বাজার।"
    brand_tagline_en: str = "Fair prices, transparent markets."
    support_email: str = ""
    field_encryption_key: str = ""
    pepper_key: str = ""
    sms_daily_budget: int = 0
    dual_review_limit: int = Field(20, ge=0)
    _ephemeral: bool = PrivateAttr(False)
    staff_2fa_required: bool = False
    feature_sms: bool = False
    otp_outbox: bool = False
    feature_community: bool = False
    feature_voice_server_stt: bool = False
    buyer_approval_required: bool = True
    database_url: str = "sqlite:///./swachchhohat.db"
    secret_key: str = ""
    access_token_expire_minutes: int = 15
    cors_origins: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        # Most settings are read directly with os.getenv where they are used
        # (pool sizes, object storage, webhooks). Ignore the ones this class
        # does not model rather than failing to start.
        extra="ignore",
        hide_input_in_errors=True,
    )

    @model_validator(mode="after")
    def validate_environment(self):
        legacy = "dev" if self.app_env == "development" else self.app_env
        if self.env and legacy and self.env != legacy:
            raise ValueError("ENV and APP_ENV disagree")
        self.env = self.env or legacy or "dev"
        self.app_env = "development" if self.env == "dev" else self.env
        if self.env == "demo":
            self.demo_mode = True
        if self.demo_mode and self.env not in {"dev", "demo"}:
            raise ValueError("DEMO_MODE is restricted to dev and demo")
        if self.debug and self.env != "dev":
            raise ValueError("DEBUG is restricted to dev")
        if not self.allowed_origins:
            raise ValueError("CORS_ORIGINS cannot be empty")
        for origin in self.allowed_origins:
            url = urlsplit(origin)
            if (url.scheme not in {"http", "https"} or not url.hostname or url.username is not None
                    or url.path or url.query or url.fragment or "*" in origin or "\\" in origin
                    or any(c.isspace() for c in origin) or url.port == 0):
                raise ValueError("CORS_ORIGINS must contain exact HTTP origins")
        deployed = self.env in {"staging", "production"}
        if not self.secret_key:
            if deployed:
                raise ValueError("SECRET_KEY must be configured in staging and production")
            self.secret_key = secrets.token_urlsafe(48)
            self._ephemeral = True
        if deployed and (len(self.secret_key) < 32 or len(set(self.secret_key)) < 12):
            raise ValueError("SECRET_KEY must be at least 32 characters in staging and production")
        if deployed and not self.database_url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
            raise ValueError("DATABASE_URL must use a persistent PostgreSQL database in staging and production")
        return self

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

