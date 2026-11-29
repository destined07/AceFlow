"""Syllabus ingestion and job-status endpoints."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user, db_session
from ..config import Settings
from ..graph.service import create_document, load_document
from ..jobs import enqueue_job
from ..models import Job, SourceDocument, User
from ..schemas.syllabus import (
    DocumentOut,
    GenerateIn,
    GenerateOut,
    JobOut,
    SyllabusTextIn,
)
from ..syllabus.extract import DocumentIngestError, extract_pasted_text, extract_pdf

router = APIRouter(prefix="/syllabi", tags=["syllabi"])


def _document_out(document: SourceDocument) -> DocumentOut:
    return DocumentOut(
        id=document.id,
        filename=document.filename,
        content_type=document.content_type,
        sha256=document.sha256,
        byte_size=document.byte_size,
        page_count=document.page_count,
        char_count=document.char_count,
        extractor=document.extractor,
        extractor_version=document.extractor_version,
        created_at=document.created_at,
    )


def _job_out(job: Job) -> JobOut:
    return JobOut(
        id=job.id,
        type=job.type,
        status=job.status,
        owner_id=job.owner_id,
        attempts=job.attempts,
        error=job.error,
        result=job.result,
        created_at=job.created_at,
        updated_at=job.updated_at,
    )


def _raise_ingest_error(exc: DocumentIngestError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.get("", response_model=list[DocumentOut])
def list_documents(
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> list[DocumentOut]:
    documents = list(
        session.scalars(
            select(SourceDocument)
            .where(SourceDocument.owner_id == user.id)
            .order_by(SourceDocument.created_at.desc())
        ).all()
    )
    return [_document_out(document) for document in documents]


@router.post("/text", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
def ingest_text(
    payload: SyllabusTextIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> DocumentOut:
    settings: Settings = request.app.state.settings
    try:
        extracted = extract_pasted_text(text=payload.text, title=payload.title, settings=settings)
    except DocumentIngestError as exc:
        _raise_ingest_error(exc)
    document = create_document(session, owner_id=user.id, extracted=extracted)
    return _document_out(document)


@router.post("/pdf", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def ingest_pdf(
    request: Request,
    file: UploadFile = File(...),
    title: str | None = Form(default=None, max_length=200),
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> DocumentOut:
    settings: Settings = request.app.state.settings
    data = await file.read(settings.max_upload_bytes + 1)
    try:
        extracted = await asyncio.wait_for(
            asyncio.to_thread(
                extract_pdf,
                data=data,
                filename=file.filename or "syllabus.pdf",
                settings=settings,
                content_type=file.content_type or "application/pdf",
            ),
            timeout=settings.pdf_extract_timeout_seconds + 5,
        )
    except DocumentIngestError as exc:
        _raise_ingest_error(exc)
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail="PDF extraction timed out.") from exc
    document = create_document(session, owner_id=user.id, extracted=extracted)
    return _document_out(document)


@router.post(
    "/{document_id}/generate",
    response_model=GenerateOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def generate_graph(
    document_id: str,
    payload: GenerateIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> GenerateOut:
    settings: Settings = request.app.state.settings
    try:
        document = load_document(session, document_id, user.id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Document not found") from exc
    job = enqueue_job(
        session,
        "graph.generate",
        {"document_id": document.id, "owner_id": user.id, "title": payload.title},
        owner_id=user.id,
        max_attempts=settings.job_max_attempts,
    )
    return GenerateOut(job_id=job.id)


jobs_router = APIRouter(prefix="/jobs", tags=["jobs"])


@jobs_router.get("/{job_id}", response_model=JobOut)
def get_job(
    job_id: str,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> JobOut:
    job = session.scalar(select(Job).where(Job.id == job_id, Job.owner_id == user.id))
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return _job_out(job)
