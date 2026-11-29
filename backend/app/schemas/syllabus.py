"""Syllabus ingestion and job-status API models."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class SyllabusTextIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1)


class DocumentOut(BaseModel):
    id: str
    filename: str
    content_type: str
    sha256: str
    byte_size: int
    page_count: int
    char_count: int
    extractor: str
    extractor_version: str
    created_at: datetime


class GenerateIn(BaseModel):
    title: str | None = Field(default=None, max_length=200)


class JobOut(BaseModel):
    id: str
    type: str
    status: str
    owner_id: str | None
    attempts: int
    error: str | None
    result: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime


class GenerateOut(BaseModel):
    job_id: str
    status: Literal["queued"] = "queued"
