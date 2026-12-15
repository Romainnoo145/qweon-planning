"""Instellingen uit omgevingsvariabelen (en optioneel het bestand in QWEON_ENV_FILE)."""

import os
import uuid
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import make_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=os.environ.get("QWEON_ENV_FILE"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["development", "test", "production"] = "development"
    database_url: SecretStr = Field(validation_alias=AliasChoices('qweon_database_url', 'database_url'))
    web_base_url: str = "http://localhost:5180"
    # Plandienst (services/qweon-planner) voor adrescontrole en routes.
    planner_url: str = Field(
        default="http://127.0.0.1:3100",
        validation_alias=AliasChoices("qweon_planner_url", "planner_url"),
    )

    web_session_ttl_hours: int = 12
    driver_session_ttl_days: int = 30
    invitation_ttl_hours: int = 72
    password_reset_ttl_minutes: int = 60
    bcrypt_rounds: int = 12

    login_max_failures_per_email: int = 5
    login_max_failures_per_ip: int = 30
    forgot_max_per_ip: int = 10
    throttle_window_minutes: int = 15

    demo_enabled: bool = False
    demo_organisation_id: uuid.UUID | None = None
    demo_database_name: str | None = None
    mail_mode: Literal["log", "smtp", "memory", "capture"] = "log"
    mail_from: str = "Qweon <noreply@qweon.invalid>"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    smtp_starttls: bool = True

    log_level: str = "INFO"

    @property
    def cookie_secure(self) -> bool:
        return self.app_env == "production"

    @model_validator(mode="after")
    def _production_is_strict(self) -> "Settings":
        if self.demo_enabled and self.demo_organisation_id is None:
            raise ValueError('DEMO_ENABLED vereist DEMO_ORGANISATION_ID')
        if self.mail_mode == 'capture' and not self.demo_enabled:
            raise ValueError('MAIL_MODE=capture is alleen toegestaan in een demo')
        if self.app_env != "production":
            return self
        problems = []
        if self.demo_enabled and (
            not self.demo_database_name or not self.demo_database_name.startswith('qweon_demo_')
            or make_url(self.database_url.get_secret_value()).database != self.demo_database_name
        ):
            problems.append('productiedemo vereist een eigen, exact overeenkomende DEMO_DATABASE_NAME')
        if not self.web_base_url.startswith("https://"):
            problems.append("WEB_BASE_URL moet https gebruiken")
        if self.mail_mode != 'capture' and (self.mail_mode != "smtp" or not self.smtp_host):
            problems.append("productie vereist MAIL_MODE=smtp met SMTP_HOST")
        if self.bcrypt_rounds < 12:
            problems.append("BCRYPT_ROUNDS moet minimaal 12 zijn")
        if problems:
            raise ValueError("; ".join(problems))
        return self


def load_settings() -> Settings:
    """Leest de instellingen uit de omgeving; verplichte velden zoals DATABASE_URL komen daarvandaan."""
    return Settings()  # type: ignore[call-arg]  # velden komen uit de omgeving, niet uit argumenten
