"""Curriculum graph review, editing, validation, and publishing endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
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
    ConceptDetailOut,
    ConceptRelationOut,
    ConceptSummaryOut,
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


def _node_out(node: ConceptNode) -> NodeOut:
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


def _published_version_or_404(graph: CurriculumGraph) -> GraphVersion:
    version = published_version(graph)
    if version is None or version.status != "published":
        raise HTTPException(status_code=404, detail="Published graph not found")
    return version


def _published_nodes(session: Session, version_id: str) -> list[ConceptNode]:
    return list(
        session.scalars(
            select(ConceptNode)
            .options(selectinload(ConceptNode.source_span))
            .where(ConceptNode.graph_version_id == version_id)
            .order_by(ConceptNode.order_index, ConceptNode.created_at, ConceptNode.id)
        ).all()
    )


def _node_sort_key(node: ConceptNode) -> tuple[int, object, str, str]:
    return (node.order_index, node.created_at, node.title.casefold(), node.id)


def _module_ids(by_id: dict[str, ConceptNode]) -> dict[str, str]:
    """Map every concept to its top-level unit, without relying on foreign keys."""
    result: dict[str, str] = {}
    for node in by_id.values():
        cursor = node
        seen: set[str] = set()
        while cursor.id not in seen:
            seen.add(cursor.id)
            if cursor.kind == "unit" or cursor.parent_id is None or cursor.parent_id not in by_id:
                result[node.id] = cursor.id
                break
            cursor = by_id[cursor.parent_id]
        else:
            # Defensive fallback for a corrupt cycle; published graphs are validated.
            result[node.id] = cursor.id
    return result


def _concept_depths(by_id: dict[str, ConceptNode]) -> dict[str, int]:
    memo: dict[str, int] = {}

    def depth(node_id: str, visiting: frozenset[str]) -> int:
        if node_id in memo:
            return memo[node_id]
        if node_id in visiting:
            return 0
        node = by_id.get(node_id)
        if node is None or node.parent_id is None:
            value = 0
        else:
            value = depth(node.parent_id, visiting | {node_id}) + 1
        memo[node_id] = value
        return value

    for node_id in by_id:
        depth(node_id, frozenset())
    return memo


def _concept_summary(node: ConceptNode, module_id: str | None) -> ConceptSummaryOut:
    return ConceptSummaryOut(
        id=node.id,
        kind=node.kind,  # type: ignore[arg-type]
        title=node.title,
        parent_id=node.parent_id,
        module_id=module_id,
        order_index=node.order_index,
    )


def _graph_out(
    session: Session,
    graph: CurriculumGraph,
    user_id: str,
    settings: Settings,
    *,
    version: GraphVersion | None = None,
) -> GraphOut:
    version = version or current_version(graph)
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
        nodes=[_node_out(node) for node in nodes],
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
            .options(
                selectinload(CurriculumGraph.versions),
                selectinload(CurriculumGraph.document),
            )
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


@router.get("/{graph_id}/published", response_model=GraphOut)
def get_published_graph(
    graph_id: str,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> GraphOut:
    """Load the immutable published version for the learning workspace."""
    settings: Settings = request.app.state.settings
    graph = _graph_or_404(session, graph_id, user.id)
    version = _published_version_or_404(graph)
    return _graph_out(session, graph, user.id, settings, version=version)


@router.get("/{graph_id}/concepts", response_model=list[ConceptSummaryOut])
def search_concepts(
    graph_id: str,
    query: str | None = Query(default=None, max_length=200),
    module_id: str | None = Query(default=None, max_length=36),
    limit: int = Query(default=100, ge=1, le=200),
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> list[ConceptSummaryOut]:
    """Search published concepts by title/description, optionally within one module."""
    graph = _graph_or_404(session, graph_id, user.id)
    version = _published_version_or_404(graph)
    nodes = _published_nodes(session, version.id)
    by_id = {node.id: node for node in nodes}
    modules = _module_ids(by_id)

    if module_id is not None:
        if module_id not in set(modules.values()):
            raise HTTPException(status_code=404, detail="Module not found in this graph")
        nodes = [node for node in nodes if modules[node.id] == module_id]

    needle = query.strip().casefold() if query else ""
    if needle:
        nodes = [
            node
            for node in nodes
            if needle in node.title.casefold() or needle in node.description.casefold()
        ]
    return [_concept_summary(node, modules[node.id]) for node in nodes[:limit]]


@router.get("/{graph_id}/concepts/{concept_id}", response_model=ConceptDetailOut)
def get_concept_detail(
    graph_id: str,
    concept_id: str,
    user: User = Depends(current_user),
    session: Session = Depends(db_session),
) -> ConceptDetailOut:
    """Return one published concept with all context needed to study and navigate."""
    graph = _graph_or_404(session, graph_id, user.id)
    version = _published_version_or_404(graph)
    nodes = _published_nodes(session, version.id)
    by_id = {node.id: node for node in nodes}
    concept = by_id.get(concept_id)
    if concept is None:
        raise HTTPException(status_code=404, detail="Concept not found in this graph")

    modules = _module_ids(by_id)
    depths = _concept_depths(by_id)
    summaries = {node.id: _concept_summary(node, modules[node.id]) for node in nodes}
    module_id = modules[concept.id]
    module_nodes = sorted(
        (node for node in nodes if modules[node.id] == module_id),
        key=lambda node: (depths[node.id], _node_sort_key(node)),
    )
    module_position = next(
        index + 1 for index, node in enumerate(module_nodes) if node.id == concept.id
    )

    siblings = sorted(
        (node for node in nodes if node.parent_id == concept.parent_id),
        key=_node_sort_key,
    )
    sibling_index = next(index for index, node in enumerate(siblings) if node.id == concept.id)
    previous = siblings[sibling_index - 1] if sibling_index > 0 else None
    next_node = siblings[sibling_index + 1] if sibling_index + 1 < len(siblings) else None

    edges = list(
        session.scalars(
            select(ConceptEdge)
            .options(selectinload(ConceptEdge.source_span))
            .where(
                ConceptEdge.graph_version_id == version.id,
                ConceptEdge.status == "accepted",
                or_(
                    ConceptEdge.prerequisite_node_id == concept.id,
                    ConceptEdge.dependent_node_id == concept.id,
                ),
            )
            .order_by(ConceptEdge.created_at, ConceptEdge.id)
        ).all()
    )

    def relation(edge: ConceptEdge, other_id: str) -> ConceptRelationOut:
        other = by_id.get(other_id)
        if other is None:
            raise HTTPException(status_code=404, detail="Concept relationship is incomplete")
        return ConceptRelationOut(
            edge_id=edge.id,
            edge_status=edge.status,  # type: ignore[arg-type]
            rationale=edge.rationale,
            source_span=_span_out(edge.source_span),
            concept=summaries[other.id],
        )

    prerequisites = [
        relation(edge, edge.prerequisite_node_id)
        for edge in edges
        if edge.dependent_node_id == concept.id
    ]
    dependents = [
        relation(edge, edge.dependent_node_id)
        for edge in edges
        if edge.prerequisite_node_id == concept.id
    ]

    return ConceptDetailOut(
        graph_id=graph.id,
        graph_title=graph.title,
        version=VersionOut(
            id=version.id,
            version_number=version.version_number,
            status=version.status,  # type: ignore[arg-type]
            published_at=version.published_at,
            created_at=version.created_at,
        ),
        document=(
            DocumentBrief(
                id=graph.document.id,
                filename=graph.document.filename,
                page_count=graph.document.page_count,
            )
            if graph.document is not None
            else None
        ),
        concept=_node_out(concept),
        module=summaries.get(module_id),
        module_concepts=[summaries[node.id] for node in module_nodes],
        module_position=module_position,
        module_size=len(module_nodes),
        prerequisites=prerequisites,
        dependents=dependents,
        previous=summaries[previous.id] if previous else None,
        next=summaries[next_node.id] if next_node else None,
        graph_node_count=len(nodes),
    )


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
