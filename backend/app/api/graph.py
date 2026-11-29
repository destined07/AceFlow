"""Curriculum graph review, editing, validation, and publishing endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..auth import current_user, db_session
from ..config import Settings
from ..graph.service import (
    create_draft_from_published,
    current_version,
    draft_version,
    load_graph,
    publish_draft,
    published_version,
    validate_draft,
)
from ..graph.validation import GraphValidationError, ValidationIssue, validate_version
from ..models import (
    ConceptEdge,
    ConceptNode,
    CurriculumGraph,
    GraphVersion,
    SourceSpan,
    User,
    new_id,
)
from ..schemas.graph import (
    DocumentBrief,
    EdgeCreateIn,
    EdgeOut,
    EdgeUpdateIn,
    GraphOut,
    GraphSummaryOut,
    NodeCreateIn,
    NodeOut,
    NodeUpdateIn,
    SourceSpanOut,
    ValidationIssueOut,
    ValidationOut,
    VersionOut,
)

router = APIRouter(prefix="/graphs", tags=["graphs"])


def _issues_out(issues: list[ValidationIssue]) -> list[ValidationIssueOut]:
    return [ValidationIssueOut(**issue.to_dict()) for issue in issues]


def _validation_error(
    issues: list[ValidationIssue], message: str = "Graph validation failed"
) -> None:
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        detail={"message": message, "issues": [issue.to_dict() for issue in issues[:50]]},
    )


def _graph_or_404(session: Session, graph_id: str, user_id: str) -> CurriculumGraph:
    try:
        return load_graph(session, graph_id, user_id)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail="Graph not found") from exc


def _span_out(span: SourceSpan | None) -> SourceSpanOut | None:
    if span is None:
        return None
    return SourceSpanOut(
        id=span.id,
        page_number=span.page_number,
        char_start=span.char_start,
        char_end=span.char_end,
        quote=span.quote,
    )


def _graph_out(
    session: Session, graph: CurriculumGraph, user_id: str, settings: Settings
) -> GraphOut:
    version = current_version(graph)
    if version is None:
        raise HTTPException(status_code=404, detail="Graph has no versions")
    nodes = list(
        session.scalars(
            select(ConceptNode)
            .options(selectinload(ConceptNode.source_span))
            .where(ConceptNode.graph_version_id == version.id)
            .order_by(ConceptNode.order_index, ConceptNode.created_at)
        ).all()
    )
    edges = list(
        session.scalars(
            select(ConceptEdge)
            .options(selectinload(ConceptEdge.source_span))
            .where(ConceptEdge.graph_version_id == version.id)
            .order_by(ConceptEdge.created_at)
        ).all()
    )
    issues: list[ValidationIssue] = []
    if version.status == "draft" and graph.document_id is not None:
        try:
            from ..graph.service import load_document

            document = load_document(session, graph.document_id, user_id)
            issues = validate_version(session, version, document, settings)
        except LookupError:
            issues = [ValidationIssue("missing_document", "document", "Source document not found.")]
    published = published_version(graph)
    return GraphOut(
        id=graph.id,
        title=graph.title,
        status=graph.status,  # type: ignore[arg-type]
        document=(
            DocumentBrief(
                id=graph.document.id,
                filename=graph.document.filename,
                page_count=graph.document.page_count,
            )
            if graph.document is not None
            else None
        ),
        published_version_number=published.version_number if published else None,
        version=VersionOut(
            id=version.id,
            version_number=version.version_number,
            status=version.status,  # type: ignore[arg-type]
            published_at=version.published_at,
            created_at=version.created_at,
        ),
        nodes=[
            NodeOut(
                id=node.id,
                kind=node.kind,  # type: ignore[arg-type]
                title=node.title,
                description=node.description,
                parent_id=node.parent_id,
                confidence=node.confidence,
                origin=node.origin,  # type: ignore[arg-type]
                order_index=node.order_index,
                source_span=_span_out(node.source_span),
            )
            for node in nodes
        ],
        edges=[
            EdgeOut(
                id=edge.id,
                prerequisite_node_id=edge.prerequisite_node_id,
                dependent_node_id=edge.dependent_node_id,
                rationale=edge.rationale,
                confidence=edge.confidence,
                origin=edge.origin,  # type: ignore[arg-type]
                status=edge.status,  # type: ignore[arg-type]
                source_span=_span_out(edge.source_span),
            )
            for edge in edges
        ],
        validation=ValidationOut(valid=not issues, issues=_issues_out(issues)),
    )


def _editable_version(graph: CurriculumGraph) -> GraphVersion:
    version = draft_version(graph)
    if version is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No editable draft exists. Create a draft version first.",
        )
    return version


def _node_in_version(session: Session, version_id: str, node_id: str) -> ConceptNode:
    node = session.scalar(
        select(ConceptNode).where(
            ConceptNode.id == node_id, ConceptNode.graph_version_id == version_id
        )
    )
    if node is None:
        raise HTTPException(status_code=404, detail="Concept not found in this draft")
    return node


def _edge_in_version(session: Session, version_id: str, edge_id: str) -> ConceptEdge:
    edge = session.scalar(
        select(ConceptEdge).where(
            ConceptEdge.id == edge_id, ConceptEdge.graph_version_id == version_id
        )
    )
    if edge is None:
        raise HTTPException(status_code=404, detail="Prerequisite not found in this draft")
    return edge


def _require_node_reference(
    session: Session,
    version_id: str,
    node_id: str | None,
    *,
    path: str,
    code: str,
    message: str,
) -> None:
    """Check client-supplied ids before a flush can raise a foreign-key IntegrityError."""
    if node_id is None:
        return
    exists = session.scalar(
        select(ConceptNode.id).where(
            ConceptNode.id == node_id, ConceptNode.graph_version_id == version_id
        )
    )
    if exists is None:
        _validation_error([ValidationIssue(code, path, message)])


def _flush_or_422(session: Session) -> None:
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        _validation_error(
            [
                ValidationIssue(
                    "foreign_key",
                    "graph",
                    "A referenced concept does not exist in this draft.",
                )
            ]
        )


def _commit_draft_or_422(
    session: Session,
    *,
    graph: CurriculumGraph,
    version: GraphVersion,
    user_id: str,
    settings: Settings,
) -> None:
    if graph.document_id is None:
        session.rollback()
        _validation_error(
            [ValidationIssue("missing_document", "document", "Source document not found.")]
        )
    try:
        from ..graph.service import load_document

        document = load_document(session, graph.document_id, user_id)
    except LookupError:
        session.rollback()
        _validation_error(
            [ValidationIssue("missing_document", "document", "Source document not found.")]
        )
        return
    issues = validate_version(session, version, document, settings)
    if issues:
        session.rollback()
        _validation_error(issues)
    session.commit()


@router.get("", response_model=list[GraphSummaryOut])
def list_graphs(
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> list[GraphSummaryOut]:
    graphs = list(
        session.scalars(
            select(CurriculumGraph)
            .where(CurriculumGraph.owner_id == user.id)
            .order_by(CurriculumGraph.updated_at.desc())
        ).all()
    )
    result: list[GraphSummaryOut] = []
    for graph in graphs:
        version = current_version(graph)
        node_count = 0
        if version is not None:
            node_count = int(
                session.scalar(
                    select(func.count())
                    .select_from(ConceptNode)
                    .where(ConceptNode.graph_version_id == version.id)
                )
                or 0
            )
        draft = draft_version(graph)
        published = published_version(graph)
        result.append(
            GraphSummaryOut(
                id=graph.id,
                title=graph.title,
                status=graph.status,  # type: ignore[arg-type]
                document_filename=graph.document.filename if graph.document else None,
                draft_version_number=draft.version_number if draft else None,
                published_version_number=published.version_number if published else None,
                node_count=node_count,
                updated_at=graph.updated_at,
            )
        )
    return result


@router.get("/{graph_id}", response_model=GraphOut)
def get_graph(
    graph_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> GraphOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    return _graph_out(session, graph, user.id, settings)


@router.post("/{graph_id}/draft", response_model=GraphOut)
def create_draft(
    graph_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> GraphOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    try:
        create_draft_from_published(session, graph=graph, owner_id=user.id, settings=settings)
    except GraphValidationError as exc:
        _validation_error(exc.issues, exc.message)
    session.refresh(graph)
    return _graph_out(session, graph, user.id, settings)


@router.post("/{graph_id}/validate", response_model=ValidationOut)
def validate(
    graph_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> ValidationOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    try:
        _version, issues = validate_draft(session, graph=graph, owner_id=user.id, settings=settings)
    except GraphValidationError as exc:
        _validation_error(exc.issues, exc.message)
    return ValidationOut(valid=not issues, issues=_issues_out(issues))


@router.post("/{graph_id}/publish", response_model=GraphOut)
def publish(
    graph_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> GraphOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    try:
        publish_draft(session, graph=graph, owner_id=user.id, settings=settings)
    except GraphValidationError as exc:
        _validation_error(exc.issues, exc.message)
    session.refresh(graph)
    return _graph_out(session, graph, user.id, settings)


@router.patch("/{graph_id}/nodes/{node_id}", response_model=NodeOut)
def update_node(
    graph_id: str,
    node_id: str,
    payload: NodeUpdateIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> NodeOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _editable_version(graph)
    node = _node_in_version(session, version.id, node_id)
    fields = payload.model_fields_set
    if "kind" in fields and payload.kind is not None:
        node.kind = payload.kind
    if "title" in fields and payload.title is not None:
        node.title = payload.title
    if "description" in fields and payload.description is not None:
        node.description = payload.description
    if "parent_id" in fields:
        _require_node_reference(
            session,
            version.id,
            payload.parent_id,
            path=f"{node.id}.parent_id",
            code="invalid_parent",
            message="Parent id does not exist in this graph.",
        )
        node.parent_id = payload.parent_id
    if "order_index" in fields and payload.order_index is not None:
        node.order_index = payload.order_index
    node.origin = "user"
    _flush_or_422(session)
    issues = []
    try:
        from ..graph.service import load_document

        document = load_document(session, graph.document_id, user.id)  # type: ignore[arg-type]
        issues = validate_version(session, version, document, settings)
    except LookupError:
        issues = [ValidationIssue("missing_document", "document", "Source document not found.")]
    if issues:
        session.rollback()
        _validation_error(issues)
    session.commit()
    session.refresh(node)
    return NodeOut(
        id=node.id,
        kind=node.kind,  # type: ignore[arg-type]
        title=node.title,
        description=node.description,
        parent_id=node.parent_id,
        confidence=node.confidence,
        origin=node.origin,  # type: ignore[arg-type]
        order_index=node.order_index,
        source_span=_span_out(node.source_span),
    )


@router.post("/{graph_id}/nodes", response_model=NodeOut, status_code=status.HTTP_201_CREATED)
def create_node(
    graph_id: str,
    payload: NodeCreateIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> NodeOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _editable_version(graph)
    _require_node_reference(
        session,
        version.id,
        payload.parent_id,
        path="concepts.new.parent_id",
        code="invalid_parent",
        message="Parent id does not exist in this graph.",
    )
    node = ConceptNode(
        id=new_id(),
        graph_version_id=version.id,
        parent_id=payload.parent_id,
        kind=payload.kind,
        title=payload.title,
        description=payload.description,
        source_span_id=None,
        confidence=1.0,
        origin="user",
        order_index=payload.order_index,
    )
    session.add(node)
    _flush_or_422(session)
    _commit_draft_or_422(session, graph=graph, version=version, user_id=user.id, settings=settings)
    session.refresh(node)
    return NodeOut(
        id=node.id,
        kind=node.kind,  # type: ignore[arg-type]
        title=node.title,
        description=node.description,
        parent_id=node.parent_id,
        confidence=node.confidence,
        origin=node.origin,  # type: ignore[arg-type]
        order_index=node.order_index,
        source_span=None,
    )


@router.post("/{graph_id}/edges", response_model=EdgeOut, status_code=status.HTTP_201_CREATED)
def create_edge(
    graph_id: str,
    payload: EdgeCreateIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> EdgeOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _editable_version(graph)
    for path, node_id in (
        ("prerequisites.new.prerequisite_node_id", payload.prerequisite_node_id),
        ("prerequisites.new.dependent_node_id", payload.dependent_node_id),
    ):
        _require_node_reference(
            session,
            version.id,
            node_id,
            path=path,
            code="invalid_edge_reference",
            message="Edge references a missing concept.",
        )
    duplicate = session.scalar(
        select(ConceptEdge).where(
            ConceptEdge.graph_version_id == version.id,
            ConceptEdge.prerequisite_node_id == payload.prerequisite_node_id,
            ConceptEdge.dependent_node_id == payload.dependent_node_id,
        )
    )
    if duplicate is not None:
        _validation_error(
            [
                ValidationIssue(
                    "duplicate_edge", "prerequisites", "That prerequisite already exists."
                )
            ]
        )
    edge = ConceptEdge(
        id=new_id(),
        graph_version_id=version.id,
        prerequisite_node_id=payload.prerequisite_node_id,
        dependent_node_id=payload.dependent_node_id,
        kind="prerequisite",
        rationale=payload.rationale,
        confidence=payload.confidence,
        source_span_id=None,
        origin="user",
        status="accepted",
    )
    session.add(edge)
    _flush_or_422(session)
    _commit_draft_or_422(session, graph=graph, version=version, user_id=user.id, settings=settings)
    session.refresh(edge)
    return EdgeOut(
        id=edge.id,
        prerequisite_node_id=edge.prerequisite_node_id,
        dependent_node_id=edge.dependent_node_id,
        rationale=edge.rationale,
        confidence=edge.confidence,
        origin=edge.origin,  # type: ignore[arg-type]
        status=edge.status,  # type: ignore[arg-type]
        source_span=None,
    )


@router.patch("/{graph_id}/edges/{edge_id}", response_model=EdgeOut)
def update_edge(
    graph_id: str,
    edge_id: str,
    payload: EdgeUpdateIn,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> EdgeOut:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _editable_version(graph)
    edge = _edge_in_version(session, version.id, edge_id)
    fields = payload.model_fields_set
    if "rationale" in fields and payload.rationale is not None:
        edge.rationale = payload.rationale
    if "confidence" in fields and payload.confidence is not None:
        edge.confidence = payload.confidence
    if "status" in fields and payload.status is not None:
        edge.status = payload.status
    if "rationale" in fields or "confidence" in fields:
        edge.origin = "user"
    _flush_or_422(session)
    _commit_draft_or_422(session, graph=graph, version=version, user_id=user.id, settings=settings)
    session.refresh(edge)
    return EdgeOut(
        id=edge.id,
        prerequisite_node_id=edge.prerequisite_node_id,
        dependent_node_id=edge.dependent_node_id,
        rationale=edge.rationale,
        confidence=edge.confidence,
        origin=edge.origin,  # type: ignore[arg-type]
        status=edge.status,  # type: ignore[arg-type]
        source_span=_span_out(edge.source_span),
    )


@router.delete("/{graph_id}/edges/{edge_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_edge(
    graph_id: str,
    edge_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> None:
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _editable_version(graph)
    edge = _edge_in_version(session, version.id, edge_id)
    session.delete(edge)
    _flush_or_422(session)
    _commit_draft_or_422(session, graph=graph, version=version, user_id=user.id, settings=settings)
