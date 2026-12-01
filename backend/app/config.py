"""Application configuration, loaded from ACEFLOW_* environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal, Self
from urllib.parse import urlsplit

from pydantic import Field, field_validator, model_validator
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
    # Empty means "claim every job type" for local development. Deployment
    # workers narrow this so the API image never claims Manim render jobs.
    worker_job_types: str = ""

    video_media_dir: Path = Path("var/media")
    video_renderer: Literal["subprocess", "service", "stub"] = "subprocess"
    video_renderer_url: str | None = None
    video_renderer_token: str | None = None
    video_manim_command: str = "manim"
    video_render_quality: Literal["low", "medium", "high"] = "low"
    video_render_timeout_seconds: float = Field(default=120, gt=0, le=600)
    video_render_memory_mb: int = Field(default=1536, gt=128, le=8192)
    video_render_file_mb: int = Field(default=200, gt=1, le=2048)
    video_plan_timeout_seconds: float = Field(default=120, gt=0, le=300)
    video_plan_max_tokens: int = Field(default=8000, gt=0, le=8192)
    video_max_clips: int = Field(default=4, ge=1, le=8)

    session_ttl_hours: int = Field(default=168, gt=0, le=720)
    session_cookie_name: str = "aceflow_session"
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    session_cookie_domain: str | None = None
    # None means "Secure in production, plain HTTP outside production".
    session_cookie_secure: bool | None = None

    demo_mode: bool = True
    demo_email: str = "demo@aceflow.example"

    max_upload_bytes: int = Field(default=20 * 1024 * 1024, gt=0, le=50 * 1024 * 1024)
    max_pdf_pages: int = Field(default=100, gt=0, le=300)
    max_extracted_chars: int = Field(default=2_000_000, gt=0, le=5_000_000)
    # PDFs need more text than a deliberate pasted topic list to rule out scans.
    min_extracted_chars: int = Field(default=80, gt=0, le=10_000)
    min_pasted_chars: int = Field(default=20, gt=0, le=10_000)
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
    def _normalize_cors_origins(cls, value: str) -> str:
        # Credentialed CORS must use exact origins, never patterns or wildcards.
        origins = [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
        if any("*" in origin for origin in origins):
            raise ValueError("ACEFLOW_CORS_ORIGINS cannot contain '*' with credentials enabled")
        if not origins:
            raise ValueError("ACEFLOW_CORS_ORIGINS must contain at least one origin")
        return ",".join(origins)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def worker_job_type_list(self) -> list[str]:
        return [item.strip() for item in self.worker_job_types.split(",") if item.strip()]

    @property
    def secure_cookies(self) -> bool:
        if self.session_cookie_secure is not None:
            return self.session_cookie_secure
        return self.environment == "production"

    @model_validator(mode="after")
    def _validate_deployment_settings(self) -> Self:
        if self.environment == "production":
            for origin in self.cors_origin_list:
                parsed = urlsplit(origin)
                if parsed.scheme != "https" and parsed.hostname not in {"localhost", "127.0.0.1"}:
                    raise ValueError("production CORS origins must use HTTPS")
        if self.session_cookie_samesite == "none" and not self.secure_cookies:
            raise ValueError("SameSite=none requires secure cookies")
        if self.environment == "production" and self.video_renderer == "stub":
            raise ValueError("the stub video renderer is not allowed in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
