"""Persistence helpers shared by video APIs and workers."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import Settings
from ..jobs.queue import enqueue_job
from ..models import (
    ConceptEdge,
    ConceptNode,
    CurriculumGraph,
    GraphVersion,
    VideoClip,
    VideoProject,
    new_id,
    utcnow,
)
from ..schemas.video import VideoClipOut, VideoProjectOut
from .planner import VideoConceptContext

TERMINAL_PROJECT_STATUSES = {"ready", "partial", "failed"}
ACTIVE_PROJECT_STATUSES = {"queued", "generating"}
CLIP_PENDING_STATUSES = {"pending", "queued", "rendering"}


def active_key_for(*, owner_id: str, graph_id: str, graph_version_id: str, concept_id: str) -> str:
    return f"video:{owner_id}:{graph_id}:{graph_version_id}:{concept_id}"[:200]


def load_project(
    session: Session, project_id: str, owner_id: str | None = None
) -> VideoProject | None:
    query = (
        select(VideoProject)
        .options(selectinload(VideoProject.clips))
        .where(VideoProject.id == project_id)
    )
    if owner_id is not None:
        query = query.where(VideoProject.owner_id == owner_id)
    return session.scalar(query)


def latest_project(
    session: Session,
    *,
    owner_id: str,
    graph_id: str,
    graph_version_id: str,
    concept_id: str,
) -> VideoProject | None:
    return session.scalar(
        select(VideoProject)
        .options(selectinload(VideoProject.clips))
        .where(
            VideoProject.owner_id == owner_id,
            VideoProject.graph_id == graph_id,
            VideoProject.graph_version_id == graph_version_id,
            VideoProject.concept_id == concept_id,
        )
        .order_by(VideoProject.created_at.desc(), VideoProject.id.desc())
        .limit(1)
    )


def active_project(
    session: Session,
    *,
    owner_id: str,
    graph_id: str,
    graph_version_id: str,
    concept_id: str,
) -> VideoProject | None:
    return session.scalar(
        select(VideoProject)
        .options(selectinload(VideoProject.clips))
        .where(
            VideoProject.owner_id == owner_id,
            VideoProject.graph_id == graph_id,
            VideoProject.graph_version_id == graph_version_id,
            VideoProject.concept_id == concept_id,
            VideoProject.status.in_(ACTIVE_PROJECT_STATUSES),
        )
        .order_by(VideoProject.created_at.desc())
        .limit(1)
    )


def create_project(
    session: Session,
    *,
    owner_id: str,
    graph: CurriculumGraph,
    version: GraphVersion,
    concept: ConceptNode,
    title: str | None = None,
) -> VideoProject:
    project = VideoProject(
        id=new_id(),
        owner_id=owner_id,
        graph_id=graph.id,
        graph_version_id=version.id,
        concept_id=concept.id,
        concept_title=concept.title,
        title=(title or f"{concept.title} — animated lesson")[:200],
        status="queued",
        active_key=active_key_for(
            owner_id=owner_id,
            graph_id=graph.id,
            graph_version_id=version.id,
            concept_id=concept.id,
        ),
    )
    session.add(project)
    session.commit()
    session.refresh(project)
    return project


def enqueue_plan(session: Session, project: VideoProject, settings: Settings) -> None:
    job = enqueue_job(
        session,
        "video.plan",
        {"project_id": project.id, "owner_id": project.owner_id},
        owner_id=project.owner_id,
        max_attempts=settings.job_max_attempts,
        idempotency_key=f"video-plan:{project.id}",
    )
    project.plan_job_id = job.id
    session.commit()


def enqueue_render(
    session: Session, project: VideoProject, clip: VideoClip, settings: Settings
) -> None:
    clip.status = "queued"
    clip.error = None
    clip.completed_at = None
    # Handler-level render failures are caught and stored on the clip, so a
    # retry here only happens when the worker itself died mid-render. One
    # automatic retry covers that case without repeatedly paying for Manim.
    job = enqueue_job(
        session,
        "video.render",
        {"project_id": project.id, "clip_id": clip.id, "owner_id": project.owner_id},
        owner_id=project.owner_id,
        max_attempts=2,
        idempotency_key=f"video-render:{clip.id}:{clip.render_count}",
    )
    clip.render_job_id = job.id
    session.commit()


def build_video_context(
    session: Session,
    *,
    graph: CurriculumGraph,
    version: GraphVersion,
    node: ConceptNode,
) -> VideoConceptContext:
    nodes = list(
        session.scalars(
            select(ConceptNode)
            .options(selectinload(ConceptNode.source_span))
            .where(ConceptNode.graph_version_id == version.id)
        ).all()
    )
    by_id = {item.id: item for item in nodes}
    module = node
    seen = {module.id}
    while module.parent_id and module.parent_id in by_id and module.parent_id not in seen:
        module = by_id[module.parent_id]
        seen.add(module.id)
    parent = by_id.get(node.parent_id) if node.parent_id else None

    edges = list(
        session.scalars(
            select(ConceptEdge).where(
                ConceptEdge.graph_version_id == version.id,
                ConceptEdge.status != "rejected",
            )
        ).all()
    )
    prerequisites: list[str] = []
    dependents: list[str] = []
    for edge in edges:
        if edge.dependent_node_id == node.id:
            other = by_id.get(edge.prerequisite_node_id)
            if other is not None and other.title not in prerequisites:
                prerequisites.append(other.title)
        if edge.prerequisite_node_id == node.id:
            other = by_id.get(edge.dependent_node_id)
            if other is not None and other.title not in dependents:
                dependents.append(other.title)

    return VideoConceptContext(
        graph_title=graph.title,
        version_number=version.version_number,
        concept_id=node.id,
        title=node.title,
        kind=node.kind,
        description=node.description,
        source_quote=node.source_span.quote if node.source_span else None,
        source_page=node.source_span.page_number if node.source_span else None,
        module_title=module.title,
        parent_title=parent.title if parent else None,
        prerequisites=prerequisites[:8],
        dependents=dependents[:8],
    )


def refresh_project_status(session: Session, project: VideoProject) -> None:
    """Derive project progress from its clips and release the active slot."""
    clips = list(
        session.scalars(
            select(VideoClip).where(VideoClip.project_id == project.id).order_by(VideoClip.position)
        ).all()
    )
    project.updated_at = utcnow()
    if not clips:
        if project.status not in TERMINAL_PROJECT_STATUSES:
            project.status = "generating"
        return

    statuses = [clip.status for clip in clips]
    succeeded = statuses.count("succeeded")
    failed = statuses.count("failed")
    pending = any(status in CLIP_PENDING_STATUSES for status in statuses)

    if pending:
        project.status = "generating"
    elif failed and succeeded:
        project.status = "partial"
    elif failed:
        project.status = "failed"
    elif succeeded == len(clips):
        project.status = "ready"
        project.error = None
    else:
        project.status = "queued"

    if project.status in TERMINAL_PROJECT_STATUSES:
        project.active_key = None
        if project.status == "failed" and not project.error:
            project.error = next((clip.error for clip in clips if clip.status == "failed"), None)
    else:
        project.active_key = active_key_for(
            owner_id=project.owner_id,
            graph_id=project.graph_id,
            graph_version_id=project.graph_version_id,
            concept_id=project.concept_id,
        )


def mark_project_failed(session: Session, project: VideoProject, error: str) -> None:
    project.status = "failed"
    project.error = error[:4000]
    project.active_key = None
    project.updated_at = utcnow()
    session.commit()


def media_project_dir(settings: Settings, project: VideoProject) -> Path:
    base = settings.video_media_dir.resolve()
    path = (base / project.owner_id / project.id).resolve()
    if base != path and base not in path.parents:
        raise ValueError("video media path escaped its configured root")
    return path


def clip_file_path(settings: Settings, project: VideoProject, clip: VideoClip) -> Path | None:
    if not clip.output_filename:
        return None
    name = Path(clip.output_filename).name
    if name != clip.output_filename or not name.endswith(".mp4"):
        return None
    return media_project_dir(settings, project) / name


def project_out(project: VideoProject) -> VideoProjectOut:
    clips = sorted(project.clips, key=lambda item: item.position)
    return VideoProjectOut(
        id=project.id,
        graph_id=project.graph_id,
        graph_version_id=project.graph_version_id,
        concept_id=project.concept_id,
        concept_title=project.concept_title,
        title=project.title,
        summary=project.summary,
        status=project.status,  # type: ignore[arg-type]
        error=project.error,
        plan_job_id=project.plan_job_id,
        clips=[
            VideoClipOut(
                id=clip.id,
                position=clip.position,
                title=clip.title,
                objective=clip.objective,
                narration=clip.narration,
                visual_plan=clip.visual_plan,
                duration_seconds=clip.duration_seconds,
                status=clip.status,  # type: ignore[arg-type]
                error=clip.error,
                playback_url=(
                    f"/api/videos/{project.id}/clips/{clip.id}/file"
                    if clip.status == "succeeded" and clip.output_filename
                    else None
                ),
                output_bytes=clip.output_bytes,
                attempts=clip.attempts,
                created_at=clip.created_at,
                updated_at=clip.updated_at,
            )
            for clip in clips
        ],
        created_at=project.created_at,
        updated_at=project.updated_at,
    )
