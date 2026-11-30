"""Application configuration, loaded from ACEFLOW_* environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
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
    llm_timeout_seconds: float = Field(default=60.0, gt=0, le=120)
    llm_max_tokens: int = Field(default=6000, gt=0, le=8192)
    llm_strict_json_schema: bool = True

    job_poll_seconds: float = Field(default=1.0, gt=0, le=60)
    job_lease_seconds: int = Field(default=120, gt=0, le=3600)
    job_max_attempts: int = Field(default=3, gt=0, le=10)

    session_ttl_hours: int = Field(default=168, gt=0, le=720)
    session_cookie_name: str = "aceflow_session"

    demo_mode: bool = True
    demo_email: str = "demo@aceflow.example"

    max_upload_bytes: int = Field(default=20 * 1024 * 1024, gt=0, le=50 * 1024 * 1024)
    max_pdf_pages: int = Field(default=100, gt=0, le=300)
    max_extracted_chars: int = Field(default=2_000_000, gt=0, le=5_000_000)
    min_extracted_chars: int = Field(default=80, gt=0, le=10_000)
    pdf_extract_timeout_seconds: float = Field(default=30.0, gt=0, le=120)

    graph_max_source_chars: int = Field(default=180_000, gt=0, le=1_000_000)
    graph_max_nodes: int = Field(default=150, gt=0, le=500)
    graph_max_edges: int = Field(default=400, gt=0, le=1_000)
    graph_max_depth: int = Field(default=4, gt=0, le=8)
    graph_generation_timeout_seconds: float = Field(default=120.0, gt=0, le=300)
    graph_llm_max_tokens: int = Field(default=6000, gt=0, le=8192)

    cors_origins: str = "http://localhost:3000"

    @field_validator("cors_origins")
    @classmethod
    def _reject_wildcard_origin(cls, value: str) -> str:
        # Credentialed CORS must never reflect an arbitrary origin.
        if "*" in [origin.strip() for origin in value.split(",")]:
            raise ValueError("ACEFLOW_CORS_ORIGINS cannot contain '*' with credentials enabled")
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
