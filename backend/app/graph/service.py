"""Persistence and versioning services for curriculum graphs."""

from __future__ import annotations

import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import Settings
from ..models import (
    ConceptEdge,
    ConceptNode,
    CurriculumGraph,
    GraphVersion,
    SourceDocument,
    SourcePage,
    SourceSpan,
    new_id,
    utcnow,
)
from ..syllabus.extract import ExtractedSyllabus
from .proposal import ProposedGraph
from .validation import (
    GraphValidationError,
    ValidationIssue,
    ensure_valid,
    resolve_span,
    validate_version,
)


def create_document(
    session: Session, *, owner_id: str, extracted: ExtractedSyllabus
) -> SourceDocument:
    normalized = extracted.normalized
    document = SourceDocument(
        id=new_id(),
        owner_id=owner_id,
        filename=extracted.filename,
        content_type=extracted.content_type,
        sha256=extracted.sha256,
        byte_size=extracted.byte_size,
        page_count=len(normalized.pages),
        extractor=extracted.extractor,
        extractor_version=extracted.extractor_version,
        text_sha256=hashlib.sha256(normalized.text.encode("utf-8")).hexdigest(),
        char_count=len(normalized.text),
        normalized_text=normalized.text,
        pages=[
            SourcePage(
                id=new_id(),
                page_number=page.page_number,
                char_start=page.char_start,
                char_end=page.char_end,
                text=page.text,
                text_sha256=hashlib.sha256(page.text.encode("utf-8")).hexdigest(),
            )
            for page in normalized.pages
        ],
    )
    session.add(document)
    session.commit()
    session.refresh(document)
    return document


def load_document(session: Session, document_id: str, owner_id: str) -> SourceDocument:
    document = session.scalar(
        select(SourceDocument)
        .options(selectinload(SourceDocument.pages))
        .where(SourceDocument.id == document_id, SourceDocument.owner_id == owner_id)
    )
    if document is None:
        raise LookupError("Document not found")
    return document


def _create_span(
    session: Session, document: SourceDocument, page_number: int, quote: str
) -> SourceSpan:
    resolved = resolve_span(document, page_number, quote)
    if resolved is None:
        raise GraphValidationError(
            [], message="A source span stopped resolving during persistence."
        )
    span = SourceSpan(
        id=new_id(),
        document_id=document.id,
        page_number=resolved.page_number,
        char_start=resolved.char_start,
        char_end=resolved.char_end,
        text_hash=hashlib.sha256(resolved.quote.encode("utf-8")).hexdigest(),
        quote=resolved.quote,
    )
    session.add(span)
    return span


def persist_generated_graph(
    session: Session,
    *,
    document: SourceDocument,
    owner_id: str,
    title: str | None,
    proposal: ProposedGraph,
    generation_job_id: str,
    settings: Settings,
) -> dict[str, str]:
    existing = session.scalar(
        select(CurriculumGraph).where(CurriculumGraph.generation_job_id == generation_job_id)
    )
    if existing is not None:
        version = session.scalar(
            select(GraphVersion)
            .where(GraphVersion.graph_id == existing.id)
            .order_by(GraphVersion.version_number.desc())
        )
        return {"graph_id": existing.id, "version_id": version.id if version else ""}

    graph = CurriculumGraph(
        id=new_id(),
        owner_id=owner_id,
        document_id=document.id,
        title=(title or proposal.title)[:200],
        status="draft",
        generation_job_id=generation_job_id,
    )
    session.add(graph)
    session.flush()
    version = GraphVersion(
        id=new_id(),
        graph_id=graph.id,
        version_number=1,
        status="draft",
        created_by=owner_id,
        notes="Generated from syllabus by the configured analyst.",
    )
    session.add(version)
    session.flush()

    id_map: dict[str, str] = {}
    for order_index, concept in enumerate(proposal.concepts):
        span = _create_span(session, document, concept.source_page, concept.source_quote)
        node = ConceptNode(
            id=new_id(),
            graph_version_id=version.id,
            parent_id=None,
            kind=concept.kind,
            title=concept.title,
            description=concept.description,
            source_span_id=span.id,
            confidence=concept.confidence,
            origin="analyst",
            order_index=order_index,
        )
        session.add(node)
        session.flush()
        id_map[concept.id] = node.id

    for concept in proposal.concepts:
        if concept.parent_id is not None:
            node = session.get(ConceptNode, id_map[concept.id])
            if node is None or concept.parent_id not in id_map:
                raise GraphValidationError(
                    [], message="A parent reference stopped resolving during persistence."
                )
            node.parent_id = id_map[concept.parent_id]

    for edge in proposal.prerequisites:
        span = _create_span(session, document, edge.source_page, edge.source_quote)
        session.add(
            ConceptEdge(
                id=new_id(),
                graph_version_id=version.id,
                prerequisite_node_id=id_map[edge.prerequisite_id],
                dependent_node_id=id_map[edge.dependent_id],
                kind="prerequisite",
                rationale=edge.rationale,
                confidence=edge.confidence,
                source_span_id=span.id,
                origin="analyst",
                status="proposed",
            )
        )

    session.flush()
    issues = validate_version(session, version, document, settings)
    ensure_valid(issues)
    session.commit()
    return {"graph_id": graph.id, "version_id": version.id}


def draft_version(graph: CurriculumGraph) -> GraphVersion | None:
    return next((version for version in graph.versions if version.status == "draft"), None)


def published_version(graph: CurriculumGraph) -> GraphVersion | None:
    """Return the currently published version, not merely the oldest one."""
    if graph.published_version_id:
        current = next(
            (version for version in graph.versions if version.id == graph.published_version_id),
            None,
        )
        if current is not None:
            return current
    return next((version for version in graph.versions if version.status == "published"), None)


def current_version(graph: CurriculumGraph) -> GraphVersion | None:
    return draft_version(graph) or published_version(graph)


def load_graph(session: Session, graph_id: str, owner_id: str) -> CurriculumGraph:
    graph = session.scalar(
        select(CurriculumGraph)
        .options(
            selectinload(CurriculumGraph.versions),
            selectinload(CurriculumGraph.document),
        )
        .where(CurriculumGraph.id == graph_id, CurriculumGraph.owner_id == owner_id)
    )
    if graph is None:
        raise LookupError("Graph not found")
    return graph


def create_draft_from_published(
    session: Session, *, graph: CurriculumGraph, owner_id: str, settings: Settings
) -> GraphVersion:
    existing = draft_version(graph)
    if existing is not None:
        return existing
    source = published_version(graph)
    if source is None:
        raise GraphValidationError([], message="This graph has no published version to copy.")
    if graph.document_id is None:
        raise GraphValidationError([], message="The source document is no longer available.")
    document = load_document(session, graph.document_id, owner_id)

    version = GraphVersion(
        id=new_id(),
        graph_id=graph.id,
        version_number=max(item.version_number for item in graph.versions) + 1,
        status="draft",
        created_by=owner_id,
        based_on_version_id=source.id,
        notes=f"Editable draft copied from published v{source.version_number}.",
    )
    session.add(version)
    session.flush()

    old_nodes = list(
        session.scalars(select(ConceptNode).where(ConceptNode.graph_version_id == source.id)).all()
    )
    id_map: dict[str, str] = {}
    for node in old_nodes:
        new_node = ConceptNode(
            id=new_id(),
            graph_version_id=version.id,
            parent_id=None,
            kind=node.kind,
            title=node.title,
            description=node.description,
            source_span_id=node.source_span_id,
            confidence=node.confidence,
            origin=node.origin,
            order_index=node.order_index,
        )
        session.add(new_node)
        session.flush()
        id_map[node.id] = new_node.id
    for node in old_nodes:
        if node.parent_id is not None:
            new_node = session.get(ConceptNode, id_map[node.id])
            if new_node is not None and node.parent_id in id_map:
                new_node.parent_id = id_map[node.parent_id]

    old_edges = list(
        session.scalars(select(ConceptEdge).where(ConceptEdge.graph_version_id == source.id)).all()
    )
    for edge in old_edges:
        session.add(
            ConceptEdge(
                id=new_id(),
                graph_version_id=version.id,
                prerequisite_node_id=id_map[edge.prerequisite_node_id],
                dependent_node_id=id_map[edge.dependent_node_id],
                kind=edge.kind,
                rationale=edge.rationale,
                confidence=edge.confidence,
                source_span_id=edge.source_span_id,
                origin=edge.origin,
                status=edge.status,
            )
        )

    graph.status = "draft"
    session.flush()
    issues = validate_version(session, version, document, settings)
    ensure_valid(issues)
    session.commit()
    return version


def validate_draft(
    session: Session, *, graph: CurriculumGraph, owner_id: str, settings: Settings
) -> tuple[GraphVersion, list]:
    version = draft_version(graph)
    if version is None:
        raise GraphValidationError([], message="This graph has no editable draft.")
    if graph.document_id is None:
        raise GraphValidationError([], message="The source document is no longer available.")
    document = load_document(session, graph.document_id, owner_id)
    return version, validate_version(session, version, document, settings)


def publish_draft(
    session: Session, *, graph: CurriculumGraph, owner_id: str, settings: Settings
) -> GraphVersion:
    version, issues = validate_draft(session, graph=graph, owner_id=owner_id, settings=settings)
    unreviewed = list(
        session.scalars(
            select(ConceptEdge).where(
                ConceptEdge.graph_version_id == version.id,
                ConceptEdge.status == "proposed",
            )
        ).all()
    )
    if unreviewed:
        issues.append(
            ValidationIssue(
                "unreviewed_prerequisite",
                "prerequisites",
                f"{len(unreviewed)} proposed prerequisite(s) require review before publishing.",
            )
        )
    ensure_valid(issues)
    version.status = "published"
    version.published_at = utcnow()
    graph.status = "published"
    graph.published_version_id = version.id
    session.commit()
    return version
