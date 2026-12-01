"""Dependencies available to job handlers."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from ..config import Settings
from ..llm.base import LLMClient
from ..tracing import TraceLogger
from ..video.render import VideoRenderer


@dataclass(frozen=True)
class JobContext:
    engine: Engine
    session_factory: sessionmaker[Session]
    llm: LLMClient
    settings: Settings
    tracer: TraceLogger
    job_id: str = ""
    renderer: VideoRenderer | None = None
