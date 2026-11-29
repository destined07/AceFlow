"""Application configuration, loaded from ACEFLOW_* environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="ACEFLOW_",
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AceFlow API"
    environment: Literal["development", "test", "production"] = "development"
    database_url: str = "sqlite:///./var/aceflow.db"
    # Alembic is the source of truth. Tests may opt into create_all.
    auto_create_tables: bool = False

    trace_dir: Path = Path("var/traces")

    llm_provider: Literal["fake", "openai_compatible"] = "fake"
    llm_base_url: str | None = None
    llm_api_key: str | None = None
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = Field(default=30.0, gt=0, le=120)
    llm_max_tokens: int = Field(default=1200, gt=0, le=8192)
    llm_strict_json_schema: bool = True

    job_poll_seconds: float = Field(default=1.0, gt=0, le=60)
    job_lease_seconds: int = Field(default=60, gt=0, le=3600)
    job_max_attempts: int = Field(default=3, gt=0, le=10)

    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
