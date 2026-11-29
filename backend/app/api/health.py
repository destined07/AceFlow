"""Health and build metadata."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy import text

from .. import __version__

router = APIRouter(tags=["system"])


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    phase: str
    llm_provider: str
    database: Literal["ok", "unavailable"]


@router.get("/health", response_model=HealthResponse)
def health(request: Request, response: Response) -> HealthResponse:
    settings = request.app.state.settings
    database = "ok"
    try:
        with request.app.state.engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:
        database = "unavailable"
        response.status_code = 503

    return HealthResponse(
        status="ok" if database == "ok" else "degraded",
        service="aceflow-api",
        version=__version__,
        environment=settings.environment,
        phase="0",
        llm_provider=settings.llm_provider,
        database=database,  # type: ignore[arg-type]
    )
