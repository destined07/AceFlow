from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.config import Settings
from app.db import create_db_engine, init_db
from app.main import create_app
from app.tracing import TraceLogger


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        environment="test",
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        auto_create_tables=True,
        trace_dir=tmp_path / "traces",
        llm_provider="fake",
        job_poll_seconds=0.01,
        video_media_dir=tmp_path / "media",
        video_renderer="stub",
    )


@pytest.fixture
def engine(settings: Settings) -> Iterator[Engine]:
    engine = create_db_engine(settings.database_url)
    init_db(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def tracer(settings: Settings) -> TraceLogger:
    return TraceLogger(settings.trace_dir)


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client
