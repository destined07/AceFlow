"""Isolated Manim rendering.

Local development runs Manim in a separate interpreter with resource limits,
scrubbed environment variables, and a disposable working directory. Deployment
uses an internal renderer service container with no database or public network
access, and the subprocess limits still apply inside that container.
"""

from __future__ import annotations

import asyncio
import contextlib
import os
import shutil
import signal
import sys
import tempfile
from pathlib import Path
from typing import Literal, Protocol

import httpx

from ..config import Settings
from .source import ensure_valid_manim_source

Quality = Literal["low", "medium", "high"]
_QUALITY_FLAGS: dict[Quality, str] = {"low": "-ql", "medium": "-qm", "high": "-qh"}


class RenderError(RuntimeError):
    """Rendering failed in a way the UI can show against one clip."""


class VideoRenderer(Protocol):
    async def render(self, source: str, *, timeout_seconds: float, quality: Quality) -> bytes:
        """Return the bytes of one MP4, or raise RenderError."""


def _set_resource_limits(timeout_seconds: float, memory_mb: int, file_mb: int) -> None:
    try:
        import resource
    except ImportError:  # pragma: no cover - POSIX deployments only
        return
    cpu = max(2, int(timeout_seconds) + 5)
    for limit, value in (
        (resource.RLIMIT_CPU, cpu),
        (resource.RLIMIT_FSIZE, max(1, file_mb) * 1024 * 1024),
        (resource.RLIMIT_NOFILE, 128),
    ):
        try:
            _soft, hard = resource.getrlimit(limit)
            resource.setrlimit(limit, (value, hard if hard != resource.RLIM_INFINITY else value))
        except (OSError, ValueError):
            continue
    # macOS sometimes rejects RLIMIT_AS; the renderer service container also has
    # a Docker memory limit, so keep going with the remaining limits.
    with contextlib.suppress(OSError, ValueError, AttributeError):
        resource.setrlimit(resource.RLIMIT_AS, (memory_mb * 1024 * 1024, memory_mb * 1024 * 1024))
    if sys.platform != "darwin":
        with contextlib.suppress(OSError, ValueError, AttributeError):
            resource.setrlimit(resource.RLIMIT_NPROC, (64, 64))


def _clean_env(work_dir: Path) -> dict[str, str]:
    tmp = work_dir / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    return {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": str(work_dir),
        "TMPDIR": str(tmp),
        "MPLCONFIGDIR": str(work_dir / ".mpl"),
        "XDG_CACHE_HOME": str(work_dir / ".cache"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
    }


def _trim_render_output(text: str, work_dir: Path) -> str:
    cleaned = text.replace(str(work_dir), "<work>")
    return cleaned[-4000:] if len(cleaned) > 4000 else cleaned


def _find_mp4(media_dir: Path) -> Path | None:
    root = media_dir.resolve()
    candidates: list[Path] = []
    for candidate in media_dir.rglob("*.mp4"):
        try:
            resolved = candidate.resolve()
        except OSError:
            continue
        if root not in resolved.parents:
            continue
        if resolved.is_file() and resolved.stat().st_size > 0:
            candidates.append(resolved)
    if not candidates:
        return None
    return max(candidates, key=lambda item: item.stat().st_mtime)


class SubprocessRenderer:
    """Run Manim locally in a disposable directory with hard limits."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def render(self, source: str, *, timeout_seconds: float, quality: Quality) -> bytes:
        ensure_valid_manim_source(source)
        command = self.settings.video_manim_command
        executable = shutil.which(command) if "/" not in command else command
        if not executable or not Path(executable).exists():
            raise RenderError(
                "Manim is not installed for this worker. Install it with the render dependency "
                "group or enable the containerized renderer service."
            )

        work_dir = Path(tempfile.mkdtemp(prefix="aceflow-render-"))
        try:
            scene_path = work_dir / "scene.py"
            scene_path.write_text(source, encoding="utf-8")
            media_dir = work_dir / "media"
            media_dir.mkdir()
            env = _clean_env(work_dir)
            argv = [
                executable,
                _QUALITY_FLAGS[quality],
                "--disable_caching",
                "--media_dir",
                str(media_dir),
                "--output_file",
                "clip",
                "--format",
                "mp4",
                str(scene_path),
                "AceFlowScene",
            ]
            try:
                process = await asyncio.create_subprocess_exec(
                    *argv,
                    cwd=work_dir,
                    env=env,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    start_new_session=True,
                    preexec_fn=lambda: _set_resource_limits(
                        timeout_seconds,
                        self.settings.video_render_memory_mb,
                        self.settings.video_render_file_mb,
                    ),
                )
            except OSError as exc:
                raise RenderError(f"could not start Manim: {exc}") from exc

            try:
                stdout, stderr = await asyncio.wait_for(
                    process.communicate(), timeout=timeout_seconds
                )
            except TimeoutError as exc:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except (ProcessLookupError, PermissionError, OSError):
                    process.kill()
                await process.wait()
                raise RenderError(f"rendering exceeded {timeout_seconds:.0f} seconds") from exc

            output = _trim_render_output(
                (stdout + b"\n" + stderr).decode("utf-8", errors="replace"), work_dir
            )
            if process.returncode != 0:
                raise RenderError(
                    f"Manim exited with code {process.returncode}: {output or 'no output'}"
                )
            video = _find_mp4(media_dir)
            if video is None:
                raise RenderError(f"Manim produced no MP4 file: {output or 'no output'}")
            max_bytes = self.settings.video_render_file_mb * 1024 * 1024
            if video.stat().st_size > max_bytes:
                raise RenderError(
                    f"rendered clip exceeded the {max_bytes // (1024 * 1024)} MB limit"
                )
            data = video.read_bytes()
            if len(data) < 12 or b"ftyp" not in data[:32]:
                raise RenderError("Manim output was not a valid MP4 file")
            return data
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)


class ServiceRenderer:
    """Send source to the internal renderer service and receive one MP4."""

    def __init__(self, settings: Settings) -> None:
        if not settings.video_renderer_url:
            raise RenderError("ACEFLOW_VIDEO_RENDERER_URL is required for the service renderer")
        self.url = settings.video_renderer_url.rstrip("/")
        self.token = settings.video_renderer_token
        self.max_bytes = settings.video_render_file_mb * 1024 * 1024

    async def render(self, source: str, *, timeout_seconds: float, quality: Quality) -> bytes:
        ensure_valid_manim_source(source)
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        payload = {
            "source": source,
            "timeout_seconds": timeout_seconds,
            "quality": quality,
        }
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds + 15) as client:
                response = await client.post(f"{self.url}/render", json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise RenderError(f"renderer service unavailable: {exc}") from exc
        if response.status_code != 200:
            try:
                detail = response.json().get("detail")
            except ValueError:
                detail = response.text
            raise RenderError(f"renderer service failed: {detail or response.status_code}")
        data = response.content
        if len(data) > self.max_bytes:
            raise RenderError("renderer service returned an oversized clip")
        if len(data) < 12 or b"ftyp" not in data[:32]:
            raise RenderError("renderer service returned an invalid MP4 file")
        return data


class StubRenderer:
    """Test-only renderer used by E2E runs; blocked in production."""

    def __init__(self, settings: Settings) -> None:
        if settings.environment == "production":
            raise RenderError("the stub renderer is not allowed in production")
        self.fixture = Path(__file__).with_name("sample.mp4")

    async def render(self, source: str, *, timeout_seconds: float, quality: Quality) -> bytes:
        ensure_valid_manim_source(source)
        if not self.fixture.exists():
            raise RenderError("stub video fixture is missing")
        return self.fixture.read_bytes()


def build_renderer(settings: Settings) -> VideoRenderer:
    if settings.video_renderer == "service":
        return ServiceRenderer(settings)
    if settings.video_renderer == "stub":
        return StubRenderer(settings)
    return SubprocessRenderer(settings)
