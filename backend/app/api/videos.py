"""Owner-scoped concept video generation, retry, and playback endpoints."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..auth import current_user, db_session
from ..config import Settings
from ..graph.service import current_version, load_graph, published_version
from ..models import ConceptNode, GraphVersion, User, VideoClip, VideoProject, utcnow
from ..schemas.video import VideoProjectOut
from ..video.service import (
    active_key_for,
    active_project,
    clip_file_path,
    create_project,
    enqueue_plan,
    enqueue_render,
    latest_project,
    load_project,
    mark_project_failed,
    project_out,
    refresh_project_status,
)
from ..video.source import validate_manim_source

router = APIRouter(tags=["videos"])


def _graph_or_404(session: Session, graph_id: str, user_id: str):
    try:
        return load_graph(session, graph_id, user_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Graph not found") from exc


def _learnable_version(graph) -> GraphVersion:
    version = published_version(graph) or current_version(graph)
    if version is None:
        raise HTTPException(status_code=404, detail="Graph has no learnable version")
    return version


def _node_or_404(session: Session, version: GraphVersion, concept_id: str) -> ConceptNode:
    node = session.scalar(
        select(ConceptNode)
        .options(selectinload(ConceptNode.source_span))
        .where(
            ConceptNode.id == concept_id,
            ConceptNode.graph_version_id == version.id,
        )
    )
    if node is None:
        raise HTTPException(status_code=404, detail="Concept not found in this graph")
    return node


def _project_or_404(session: Session, project_id: str, user_id: str) -> VideoProject:
    project = load_project(session, project_id, user_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Video not found")
    return project


def _queue_plan(session: Session, project: VideoProject, settings: Settings) -> VideoProjectOut:
    try:
        enqueue_plan(session, project, settings)
    except Exception as exc:
        mark_project_failed(session, project, f"Could not queue video planning: {exc}")
        raise HTTPException(status_code=503, detail="Could not queue video planning") from exc
    session.refresh(project)
    return project_out(project)


def _start_for_concept(
    session: Session,
    *,
    graph,
    version: GraphVersion,
    concept: ConceptNode,
    user_id: str,
    settings: Settings,
    title: str | None = None,
) -> VideoProjectOut:
    existing = active_project(
        session,
        owner_id=user_id,
        graph_id=graph.id,
        graph_version_id=version.id,
        concept_id=concept.id,
    )
    if existing is not None:
        return project_out(existing)
    try:
        project = create_project(
            session,
            owner_id=user_id,
            graph=graph,
            version=version,
            concept=concept,
            title=title,
        )
    except IntegrityError:
        session.rollback()
        existing = active_project(
            session,
            owner_id=user_id,
            graph_id=graph.id,
            graph_version_id=version.id,
            concept_id=concept.id,
        )
        if existing is not None:
            return project_out(existing)
        raise HTTPException(
            status_code=409, detail="Video generation is already starting"
        ) from None
    return _queue_plan(session, project, settings)


@router.get(
    "/graphs/{graph_id}/concepts/{concept_id}/video",
    response_model=VideoProjectOut,
)
def get_concept_video(
    graph_id: str,
    concept_id: str,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> VideoProjectOut:
    graph = _graph_or_404(session, graph_id, user.id)
    version = _learnable_version(graph)
    concept = _node_or_404(session, version, concept_id)
    project = latest_project(
        session,
        owner_id=user.id,
        graph_id=graph.id,
        graph_version_id=version.id,
        concept_id=concept.id,
    )
    if project is None:
        raise HTTPException(status_code=404, detail="No video has been generated yet")
    return project_out(project)


@router.post(
    "/graphs/{graph_id}/concepts/{concept_id}/video",
    response_model=VideoProjectOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def start_concept_video(
    graph_id: str,
    concept_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> VideoProjectOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _learnable_version(graph)
    concept = _node_or_404(session, version, concept_id)
    return _start_for_concept(
        session,
        graph=graph,
        version=version,
        concept=concept,
        user_id=user.id,
        settings=settings,
    )


@router.get("/videos/{project_id}", response_model=VideoProjectOut)
def get_video(
    project_id: str,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> VideoProjectOut:
    return project_out(_project_or_404(session, project_id, user.id))


@router.post(
    "/videos/{project_id}/regenerate",
    response_model=VideoProjectOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def regenerate_video(
    project_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> VideoProjectOut:
    settings: Settings = request.app.state.settings
    previous = _project_or_404(session, project_id, user.id)
    existing = active_project(
        session,
        owner_id=user.id,
        graph_id=previous.graph_id,
        graph_version_id=previous.graph_version_id,
        concept_id=previous.concept_id,
    )
    if existing is not None:
        return project_out(existing)
    graph = _graph_or_404(session, previous.graph_id, user.id)
    version = session.scalar(
        select(GraphVersion).where(
            GraphVersion.id == previous.graph_version_id,
            GraphVersion.graph_id == graph.id,
        )
    )
    if version is None:
        raise HTTPException(status_code=404, detail="The graph version is no longer available")
    concept = _node_or_404(session, version, previous.concept_id)
    return _start_for_concept(
        session,
        graph=graph,
        version=version,
        concept=concept,
        user_id=user.id,
        settings=settings,
    )


@router.post(
    "/videos/{project_id}/clips/{clip_id}/retry",
    response_model=VideoProjectOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def retry_video_clip(
    project_id: str,
    clip_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> VideoProjectOut:
    settings: Settings = request.app.state.settings
    project = _project_or_404(session, project_id, user.id)
    clip = session.scalar(
        select(VideoClip).where(
            VideoClip.id == clip_id,
            VideoClip.project_id == project.id,
        )
    )
    if clip is None:
        raise HTTPException(status_code=404, detail="Video clip not found")
    if project.status in {"queued", "generating"}:
        raise HTTPException(status_code=409, detail="Wait for the current render to finish")
    if clip.status != "failed":
        raise HTTPException(status_code=409, detail="Only a failed clip can be retried")
    source_issues = validate_manim_source(clip.manim_source)
    if source_issues:
        raise HTTPException(
            status_code=409,
            detail=(
                "This clip's generated source is invalid. Regenerate the video to create "
                "a new plan: " + "; ".join(source_issues[:3])
            ),
        )

    concept = session.get(ConceptNode, project.concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="Concept no longer exists")
    project.status = "generating"
    project.error = None
    project.active_key = active_key_for(
        owner_id=project.owner_id,
        graph_id=project.graph_id,
        graph_version_id=project.graph_version_id,
        concept_id=project.concept_id,
    )
    clip.status = "queued"
    clip.error = None
    clip.output_filename = None
    clip.output_bytes = None
    clip.render_count += 1
    clip.render_job_id = None
    clip.started_at = None
    clip.completed_at = None
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409, detail="Another video is already being generated for this concept"
        ) from None

    try:
        enqueue_render(session, project, clip, settings)
    except Exception as exc:
        clip.status = "failed"
        clip.error = f"Could not queue clip retry: {exc}"[:4000]
        clip.completed_at = utcnow()
        mark_project_failed(session, project, clip.error)
        raise HTTPException(status_code=503, detail="Could not queue clip retry") from exc
    refresh_project_status(session, project)
    session.commit()
    session.refresh(project)
    return project_out(project)


@router.get("/videos/{project_id}/clips/{clip_id}/file")
def get_video_clip_file(
    project_id: str,
    clip_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> FileResponse:
    settings: Settings = request.app.state.settings
    project = _project_or_404(session, project_id, user.id)
    clip = session.scalar(
        select(VideoClip).where(
            VideoClip.id == clip_id,
            VideoClip.project_id == project.id,
        )
    )
    if clip is None or clip.status != "succeeded":
        raise HTTPException(status_code=404, detail="Video clip not found")
    path: Path | None = clip_file_path(settings, project, clip)
    if path is None or not path.is_file():
        raise HTTPException(status_code=404, detail="Video file is not available")
    return FileResponse(
        path,
        media_type="video/mp4",
        filename=f"{clip.id}.mp4",
        content_disposition_type="inline",
        headers={"Cache-Control": "private, max-age=3600"},
    )
