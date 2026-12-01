"""Minimal internal HTTP service that executes validated Manim source.

The service has no database access and is deployed on a Docker network without
a public route. The worker sends only validated source and receives one MP4
back; the untrusted code runs inside this container's Manim subprocess.
"""

from __future__ import annotations

import hmac
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .config import Settings, get_settings
from .video.render import RenderError, SubprocessRenderer
from .video.source import SourceValidationError, ensure_valid_manim_source

app = FastAPI(title="AceFlow Manim Renderer", version="1")
_settings: Settings = get_settings()
_renderer = SubprocessRenderer(_settings)


class RenderRequest(BaseModel):
    source: str = Field(min_length=20, max_length=60_000)
    timeout_seconds: float = Field(default=120, gt=0, le=600)
    quality: Literal["low", "medium", "high"] = "low"


def _authorize(authorization: str) -> None:
    expected = _settings.video_renderer_token
    if not expected:
        return
    supplied = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid renderer token")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "aceflow-renderer"}


@app.post("/render")
async def render(
    payload: RenderRequest,
    authorization: str = Header(default=""),
) -> Response:
    _authorize(authorization)
    try:
        ensure_valid_manim_source(payload.source)
        data = await _renderer.render(
            payload.source,
            timeout_seconds=min(payload.timeout_seconds, _settings.video_render_timeout_seconds),
            quality=payload.quality,
        )
    except SourceValidationError as exc:
        raise HTTPException(status_code=422, detail="; ".join(exc.issues[:5])) from exc
    except RenderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return Response(content=data, media_type="video/mp4")
