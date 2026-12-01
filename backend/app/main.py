"""FastAPI application factory."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .api import (
    auth_router,
    demo_router,
    graph_router,
    health_router,
    jobs_router,
    syllabi_router,
    videos_router,
)
from .config import Settings, get_settings
from .db import create_db_engine, create_session_factory, init_db
from .llm import build_llm_client
from .middleware import RequestPolicyMiddleware
from .tracing import TraceLogger


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    engine = create_db_engine(settings.database_url)
    session_factory = create_session_factory(engine)
    tracer = TraceLogger(settings.trace_dir)
    llm_client = build_llm_client(settings, tracer)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if settings.auto_create_tables:
            init_db(engine)
        yield
        engine.dispose()

    app = FastAPI(
        title="AceFlow API",
        version=__version__,
        description="Plan, Visualise, and Ace. Phase 1: syllabus ingestion and concept graphs.",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.tracer = tracer
    app.state.llm = llm_client

    app.add_middleware(RequestPolicyMiddleware, settings=settings)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    # Bare /health is a compatibility alias; the canonical route is /api/health.
    app.include_router(health_router)
    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(demo_router, prefix="/api")
    app.include_router(syllabi_router, prefix="/api")
    app.include_router(jobs_router, prefix="/api")
    app.include_router(graph_router, prefix="/api")
    app.include_router(videos_router, prefix="/api")
    return app


app = create_app()
