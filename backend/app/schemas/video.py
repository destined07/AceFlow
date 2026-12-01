"""API models for concept video generation and playback."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

VideoProjectStatus = Literal["queued", "generating", "ready", "partial", "failed"]
VideoClipStatus = Literal["pending", "queued", "rendering", "succeeded", "failed"]


class VideoClipOut(BaseModel):
    id: str
    position: int
    title: str
    objective: str
    narration: str
    visual_plan: str
    duration_seconds: float
    status: VideoClipStatus
    error: str | None
    playback_url: str | None
    output_bytes: int | None
    attempts: int
    created_at: datetime
    updated_at: datetime


class VideoProjectOut(BaseModel):
    id: str
    graph_id: str
    graph_version_id: str
    concept_id: str
    concept_title: str
    title: str
    summary: str | None
    status: VideoProjectStatus
    error: str | None
    plan_job_id: str | None
    clips: list[VideoClipOut]
    created_at: datetime
    updated_at: datetime
