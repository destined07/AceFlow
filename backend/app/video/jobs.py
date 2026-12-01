"""Background jobs for video planning and independent clip rendering."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings
from ..jobs.context import JobContext
from ..models import GraphVersion, VideoClip, VideoProject, utcnow
from .planner import (
    VideoPlan,
    build_video_repair_messages,
    generate_video_plan,
)
from .render import build_renderer
from .service import (
    active_key_for,
    build_video_context,
    enqueue_render,
    load_project,
    mark_project_failed,
    media_project_dir,
    refresh_project_status,
)
from .source import validate_manim_source


def _plan_source_issues(plan: VideoPlan) -> list[str]:
    issues: list[str] = []
    for index, clip in enumerate(plan.clips, start=1):
        for issue in validate_manim_source(clip.manim_source):
            issues.append(f"clip {index} ({clip.title}): {issue}")
    return issues


def _cap_clips(plan: VideoPlan, maximum: int) -> VideoPlan:
    if len(plan.clips) <= maximum:
        return plan
    return plan.model_copy(update={"clips": plan.clips[:maximum]})


def _pending_render_clips(session: Session, project: VideoProject) -> list[VideoClip]:
    return list(
        session.scalars(
            select(VideoClip)
            .where(
                VideoClip.project_id == project.id,
                VideoClip.status == "pending",
                VideoClip.render_job_id.is_(None),
            )
            .order_by(VideoClip.position)
        ).all()
    )


async def handle_video_plan(payload: dict[str, Any], context: JobContext) -> dict[str, Any]:
    project_id = str(payload.get("project_id", ""))
    owner_id = str(payload.get("owner_id", ""))
    if not project_id or not owner_id:
        raise ValueError("video plan job is missing project_id or owner_id")

    with context.session_factory() as session:
        project = load_project(session, project_id, owner_id)
        if project is None:
            raise ValueError("video project not found")
        project.status = "generating"
        project.error = None
        project.active_key = active_key_for(
            owner_id=project.owner_id,
            graph_id=project.graph_id,
            graph_version_id=project.graph_version_id,
            concept_id=project.concept_id,
        )
        session.commit()

        if not project.clips:
            version = session.get(GraphVersion, project.graph_version_id)
            concept = None
            if version is not None:
                concept = next(
                    (node for node in version.nodes if node.id == project.concept_id),
                    None,
                )
            if version is None or concept is None:
                mark_project_failed(
                    session, project, "The concept is no longer available for this video."
                )
                return {"project_id": project.id, "status": "failed"}

            graph = concept.version.graph if concept.version else None
            if graph is None:
                mark_project_failed(session, project, "The learning map is no longer available.")
                return {"project_id": project.id, "status": "failed"}

            video_context = build_video_context(session, graph=graph, version=version, node=concept)
            try:
                plan = await generate_video_plan(context.llm, video_context, context.settings)
                issues = _plan_source_issues(plan)
                if issues:
                    plan = await generate_video_plan(
                        context.llm,
                        video_context,
                        context.settings,
                        messages=build_video_repair_messages(video_context, issues),
                    )
                    issues = _plan_source_issues(plan)
            except Exception as exc:
                mark_project_failed(session, project, f"{type(exc).__name__}: {exc}")
                raise

            plan = _cap_clips(plan, context.settings.video_max_clips)
            source_issues = _plan_source_issues(plan)
            project.plan = plan.model_dump()
            project.title = plan.title[:200]
            project.summary = plan.summary
            for index, clip_plan in enumerate(plan.clips):
                clip_errors = [
                    issue for issue in source_issues if issue.startswith(f"clip {index + 1} (")
                ]
                clip = VideoClip(
                    project_id=project.id,
                    position=index,
                    title=clip_plan.title,
                    objective=clip_plan.objective,
                    narration=clip_plan.narration,
                    visual_plan=clip_plan.visual_plan,
                    duration_seconds=clip_plan.duration_seconds,
                    manim_source=clip_plan.manim_source,
                    status="failed" if clip_errors else "pending",
                    error=("Generated Manim source failed validation: " + "; ".join(clip_errors))[
                        :4000
                    ]
                    if clip_errors
                    else None,
                    completed_at=utcnow() if clip_errors else None,
                )
                session.add(clip)
            session.commit()
        else:
            # A retried plan job may have persisted clips before crashing. Never
            # plan twice; fill in any render jobs that were not enqueued.
            pass

        for clip in _pending_render_clips(session, project):
            enqueue_render(session, project, clip, context.settings)

        refresh_project_status(session, project)
        session.commit()
        session.refresh(project)
        return {
            "project_id": project.id,
            "status": project.status,
            "clip_count": len(project.clips),
        }


def _write_clip_file(
    settings: Settings,
    project: VideoProject,
    clip: VideoClip,
    data: bytes,
) -> tuple[str, int]:
    directory = media_project_dir(settings, project)
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    filename = f"{clip.id}.mp4"
    target = directory / filename
    handle, temporary = tempfile.mkstemp(prefix=f".{clip.id}.", suffix=".tmp", dir=directory)
    try:
        with os.fdopen(handle, "wb") as stream:
            stream.write(data)
        os.chmod(temporary, 0o600)
        os.replace(temporary, target)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return filename, len(data)


async def handle_video_render(payload: dict[str, Any], context: JobContext) -> dict[str, Any]:
    project_id = str(payload.get("project_id", ""))
    clip_id = str(payload.get("clip_id", ""))
    owner_id = str(payload.get("owner_id", ""))
    if not project_id or not clip_id or not owner_id:
        raise ValueError("video render job is missing project_id, clip_id, or owner_id")

    with context.session_factory() as session:
        project = load_project(session, project_id, owner_id)
        if project is None:
            raise ValueError("video project not found")
        clip = session.scalar(
            select(VideoClip).where(VideoClip.id == clip_id, VideoClip.project_id == project.id)
        )
        if clip is None:
            raise ValueError("video clip not found")

        # A duplicate delivery is harmless once the MP4 exists.
        if clip.status == "succeeded" and clip.output_filename:
            return {"project_id": project.id, "clip_id": clip.id, "status": "succeeded"}

        clip.status = "rendering"
        clip.error = None
        clip.started_at = utcnow()
        clip.completed_at = None
        clip.attempts += 1
        project.status = "generating"
        project.active_key = active_key_for(
            owner_id=project.owner_id,
            graph_id=project.graph_id,
            graph_version_id=project.graph_version_id,
            concept_id=project.concept_id,
        )
        session.commit()

        source_issues = validate_manim_source(clip.manim_source)
        if source_issues:
            clip.status = "failed"
            clip.error = ("Generated Manim source failed validation: " + "; ".join(source_issues))[
                :4000
            ]
            clip.completed_at = utcnow()
            refresh_project_status(session, project)
            session.commit()
            return {"project_id": project.id, "clip_id": clip.id, "status": "failed"}

        renderer = context.renderer or build_renderer(context.settings)
        try:
            data = await renderer.render(
                clip.manim_source,
                timeout_seconds=context.settings.video_render_timeout_seconds,
                quality=context.settings.video_render_quality,
            )
            filename, size = _write_clip_file(context.settings, project, clip, data)
        except Exception as exc:
            clip.status = "failed"
            clip.error = f"{type(exc).__name__}: {exc}"[:4000]
            clip.completed_at = utcnow()
            refresh_project_status(session, project)
            session.commit()
            return {"project_id": project.id, "clip_id": clip.id, "status": "failed"}

        clip.status = "succeeded"
        clip.error = None
        clip.output_filename = filename
        clip.output_bytes = size
        clip.completed_at = utcnow()
        refresh_project_status(session, project)
        session.commit()
        return {
            "project_id": project.id,
            "clip_id": clip.id,
            "status": "succeeded",
            "bytes": size,
        }


VIDEO_HANDLERS = {
    "video.plan": handle_video_plan,
    "video.render": handle_video_render,
}


__all__ = ["VIDEO_HANDLERS", "handle_video_plan", "handle_video_render"]
