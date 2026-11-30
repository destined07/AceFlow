"""Deterministic validation of analyst proposals and stored draft versions.

Nothing here calls an LLM. Validation issues are returned to callers and are
rendered in the UI; invalid input is never silently repaired.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..config import Settings
from ..models import ConceptEdge, ConceptNode, SourceDocument, SourceSpan
from ..syllabus.text import normalize_text
from .proposal import ProposedGraph

KIND_RANK = {"unit": 0, "topic": 1, "subtopic": 2, "concept": 3}
ALLOWED_PARENT_RANKS = {
    "unit": set(),
    "topic": {0},
    "subtopic": {0, 1},
    "concept": {0, 1, 2},
}

_HTML_TAG_RE = re.compile(
    r"<\s*/?\s*(script|iframe|object|embed|style|link|meta|svg|img|a|div|span|p|br|"
    r"form|input|button|table|td|tr|ul|ol|li|h[1-6])\b[^>]*>",
    re.IGNORECASE,
)
_SCHEME_RE = re.compile(r"\b(?:javascript|vbscript|data:text/html)\s*:", re.IGNORECASE)
_EVENT_RE = re.compile(r"\bon[a-z]{3,20}\s*=", re.IGNORECASE)
_COMMENT_RE = re.compile(r"<!--|-->")


@dataclass(frozen=True)
class ValidationIssue:
    code: str
    path: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return {"code": self.code, "path": self.path, "message": self.message}


class GraphValidationError(Exception):
    """Raised by services when a graph must not be persisted/published."""

    def __init__(self, issues: list[ValidationIssue], *, message: str = "Graph validation failed"):
        super().__init__(message)
        self.issues = issues
        self.message = message

    def as_dict(self) -> dict[str, object]:
        return {
            "code": "graph_validation_failed",
            "message": self.message,
            "issues": [issue.to_dict() for issue in self.issues[:25]],
        }


@dataclass(frozen=True)
class NodeData:
    id: str
    kind: str
    parent_id: str | None
    title: str
    description: str
    origin: str


@dataclass(frozen=True)
class EdgeData:
    id: str
    prerequisite_node_id: str
    dependent_node_id: str
    rationale: str
    origin: str
    status: str


@dataclass(frozen=True)
class ResolvedSpan:
    page_number: int
    char_start: int
    char_end: int
    quote: str


def _content_issues(path: str, value: str) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    if not isinstance(value, str):
        return [ValidationIssue("field_type", path, "Expected text.")]
    if any(ord(char) < 32 and char not in "\n\t" for char in value):
        issues.append(
            ValidationIssue("unsafe_character", path, "Control characters are not allowed.")
        )
    if _HTML_TAG_RE.search(value) or _COMMENT_RE.search(value):
        issues.append(ValidationIssue("html_content", path, "HTML tags are not allowed."))
    if _SCHEME_RE.search(value) or _EVENT_RE.search(value):
        issues.append(
            ValidationIssue("executable_content", path, "Executable content is not allowed.")
        )
    return issues


def _title_key(title: str) -> str:
    return " ".join(title.casefold().split())


def _title_tokens(title: str) -> frozenset[str]:
    tokens: set[str] = set()
    for raw in re.findall(r"[a-z0-9]+", title.casefold()):
        token = raw[:-1] if len(raw) > 3 and raw.endswith("s") else raw
        tokens.add(token)
    return frozenset(tokens)


def _title_issues(nodes: list[NodeData]) -> list[ValidationIssue]:
    """Report duplicate/near-duplicate siblings without merging their identities."""
    issues: list[ValidationIssue] = []
    seen: dict[tuple[str, str | None, str], list[NodeData]] = {}
    for node in nodes:
        key = (node.kind, node.parent_id, _title_key(node.title))
        if key in seen:
            issues.append(
                ValidationIssue(
                    "duplicate_title",
                    f"concepts.{node.id}.title",
                    "A sibling with the same title already exists; give it a precise qualifier.",
                )
            )
        else:
            seen[key] = [node]

    siblings: dict[tuple[str, str | None], list[NodeData]] = {}
    for node in nodes:
        siblings.setdefault((node.kind, node.parent_id), []).append(node)
    for group in siblings.values():
        for index, node in enumerate(group):
            tokens = _title_tokens(node.title)
            if len(tokens) < 2:
                continue
            for other in group[index + 1 :]:
                other_tokens = _title_tokens(other.title)
                if len(other_tokens) < 2 or _title_key(node.title) == _title_key(other.title):
                    continue
                union = tokens | other_tokens
                similarity = len(tokens & other_tokens) / len(union) if union else 0.0
                if similarity >= 0.8:
                    issues.append(
                        ValidationIssue(
                            "near_duplicate_title",
                            f"concepts.{other.id}.title",
                            "This title is nearly identical to a sibling; use a distinct term.",
                        )
                    )
    return issues


def _cycle_path(adjacency: dict[str, list[str]]) -> list[str] | None:
    state: dict[str, int] = {}
    stack: list[str] = []

    def visit(node: str) -> list[str] | None:
        state[node] = 1
        stack.append(node)
        for child in adjacency.get(node, []):
            if state.get(child) == 1:
                start = stack.index(child)
                return [*stack[start:], child]
            if state.get(child, 0) == 0:
                found = visit(child)
                if found:
                    return found
        stack.pop()
        state[node] = 2
        return None

    for node in adjacency:
        if state.get(node, 0) == 0:
            found = visit(node)
            if found:
                return found
    return None


def _validate_structure(
    nodes: list[NodeData],
    edges: list[EdgeData],
    settings: Settings,
    issues: list[ValidationIssue],
) -> dict[str, NodeData]:
    if len(nodes) > settings.graph_max_nodes:
        issues.append(
            ValidationIssue(
                "graph_too_large",
                "concepts",
                f"{len(nodes)} nodes exceed the limit of {settings.graph_max_nodes}.",
            )
        )
    if len(edges) > settings.graph_max_edges:
        issues.append(
            ValidationIssue(
                "graph_too_many_edges",
                "prerequisites",
                f"{len(edges)} edges exceed the limit of {settings.graph_max_edges}.",
            )
        )

    nodes_by_id: dict[str, NodeData] = {}
    for node in nodes:
        if node.id in nodes_by_id:
            issues.append(
                ValidationIssue("duplicate_node_id", f"concepts.{node.id}", "Duplicate concept id.")
            )
            continue
        nodes_by_id[node.id] = node
        issues.extend(_content_issues(f"concepts.{node.id}.title", node.title))
        issues.extend(_content_issues(f"concepts.{node.id}.description", node.description))
        if node.kind not in KIND_RANK:
            issues.append(
                ValidationIssue("invalid_kind", f"concepts.{node.id}.kind", "Unknown concept kind.")
            )

    issues.extend(_title_issues(nodes))

    if not any(node.kind == "unit" for node in nodes):
        issues.append(
            ValidationIssue("no_unit_root", "concepts", "At least one unit root is required.")
        )
    if not any(node.kind == "concept" for node in nodes):
        issues.append(
            ValidationIssue("no_concept", "concepts", "At least one testable concept is required.")
        )

    for node in nodes:
        path = f"concepts.{node.id}"
        if node.kind == "unit" and node.parent_id is not None:
            issues.append(
                ValidationIssue("unit_has_parent", f"{path}.parent_id", "A unit must be a root.")
            )
        if node.kind != "unit" and node.parent_id is None:
            issues.append(
                ValidationIssue(
                    "missing_parent", f"{path}.parent_id", "Non-unit nodes require a parent."
                )
            )
            continue
        if node.parent_id is None:
            continue
        parent = nodes_by_id.get(node.parent_id)
        if parent is None:
            issues.append(
                ValidationIssue(
                    "invalid_parent", f"{path}.parent_id", "Parent id does not exist in this graph."
                )
            )
            continue
        if parent.id == node.id:
            issues.append(
                ValidationIssue("self_parent", f"{path}.parent_id", "A node cannot parent itself.")
            )
            continue
        node_rank = KIND_RANK.get(node.kind, 99)
        parent_rank = KIND_RANK.get(parent.kind, -1)
        if (
            parent_rank not in ALLOWED_PARENT_RANKS.get(node.kind, set())
            or parent_rank >= node_rank
        ):
            issues.append(
                ValidationIssue(
                    "invalid_hierarchy",
                    f"{path}.parent_id",
                    f"A {node.kind} cannot have a {parent.kind} parent.",
                )
            )
        seen: set[str] = {node.id}
        cursor = parent
        depth = 1
        while cursor is not None:
            if cursor.id in seen:
                issues.append(
                    ValidationIssue(
                        "hierarchy_cycle", f"{path}.parent_id", "Containment forms a cycle."
                    )
                )
                break
            seen.add(cursor.id)
            depth += 1
            if depth > settings.graph_max_depth:
                issues.append(
                    ValidationIssue(
                        "hierarchy_too_deep",
                        f"{path}.parent_id",
                        f"Hierarchy exceeds depth {settings.graph_max_depth}.",
                    )
                )
                break
            if cursor.parent_id is None:
                if cursor.kind != "unit":
                    issues.append(
                        ValidationIssue(
                            "orphan_node",
                            f"{path}.parent_id",
                            "The root of this branch is not a unit.",
                        )
                    )
                break
            next_parent = nodes_by_id.get(cursor.parent_id)
            if next_parent is None:
                issues.append(
                    ValidationIssue(
                        "invalid_parent",
                        f"{path}.parent_id",
                        "An ancestor id does not exist in this graph.",
                    )
                )
                break
            cursor = next_parent

    edge_ids: set[str] = set()
    edge_pairs: set[tuple[str, str]] = set()
    adjacency: dict[str, list[str]] = {}
    active_edges = [edge for edge in edges if edge.status != "rejected"]
    for edge in active_edges:
        path = f"prerequisites.{edge.id}"
        if edge.id in edge_ids:
            issues.append(ValidationIssue("duplicate_edge_id", path, "Duplicate prerequisite id."))
        edge_ids.add(edge.id)
        issues.extend(_content_issues(f"{path}.rationale", edge.rationale))
        if edge.prerequisite_node_id == edge.dependent_node_id:
            issues.append(
                ValidationIssue("self_edge", path, "A concept cannot be a prerequisite of itself.")
            )
            continue
        prerequisite = nodes_by_id.get(edge.prerequisite_node_id)
        dependent = nodes_by_id.get(edge.dependent_node_id)
        if prerequisite is None or dependent is None:
            issues.append(
                ValidationIssue(
                    "invalid_edge_reference", path, "Edge references a missing concept."
                )
            )
            continue
        if prerequisite.kind != "concept" or dependent.kind != "concept":
            issues.append(
                ValidationIssue(
                    "edge_endpoint_kind",
                    path,
                    "Prerequisite edges must connect concept nodes.",
                )
            )
            continue
        pair = (edge.prerequisite_node_id, edge.dependent_node_id)
        if pair in edge_pairs:
            issues.append(
                ValidationIssue("duplicate_edge", path, "Duplicate prerequisite relationship.")
            )
        edge_pairs.add(pair)
        adjacency.setdefault(edge.prerequisite_node_id, []).append(edge.dependent_node_id)

    cycle = _cycle_path(adjacency)
    if cycle:
        issues.append(
            ValidationIssue(
                "prerequisite_cycle",
                "prerequisites",
                "Prerequisite cycle: " + " -> ".join(cycle),
            )
        )
    return nodes_by_id


def resolve_span(document: SourceDocument, page_number: int, quote: str) -> ResolvedSpan | None:
    page = next((p for p in document.pages if p.page_number == page_number), None)
    if page is None:
        return None
    needle = normalize_text(quote)
    if not needle or len(needle) < 3:
        return None
    index = page.text.find(needle)
    if index < 0:
        index = page.text.casefold().find(needle.casefold())
    if index < 0:
        return None
    actual = page.text[index : index + len(needle)]
    return ResolvedSpan(
        page_number=page_number,
        char_start=page.char_start + index,
        char_end=page.char_start + index + len(actual),
        quote=actual,
    )


def validate_proposal(
    proposal: ProposedGraph, document: SourceDocument, settings: Settings
) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    issues.extend(_content_issues("title", proposal.title))
    issues.extend(_content_issues("summary", proposal.summary))

    proposal_nodes = [
        NodeData(
            id=node.id,
            kind=node.kind,
            parent_id=node.parent_id,
            title=node.title,
            description=node.description,
            origin="analyst",
        )
        for node in proposal.concepts
    ]
    proposal_edges = [
        EdgeData(
            id=edge.id,
            prerequisite_node_id=edge.prerequisite_id,
            dependent_node_id=edge.dependent_id,
            rationale=edge.rationale,
            origin="analyst",
            status="proposed",
        )
        for edge in proposal.prerequisites
    ]
    _validate_structure(proposal_nodes, proposal_edges, settings, issues)

    for node in proposal.concepts:
        span = resolve_span(document, node.source_page, node.source_quote)
        if span is None:
            issues.append(
                ValidationIssue(
                    "unresolved_source_span",
                    f"concepts.{node.id}.source_quote",
                    "Quote does not resolve on the stated page of the normalized syllabus text.",
                )
            )
    for edge in proposal.prerequisites:
        span = resolve_span(document, edge.source_page, edge.source_quote)
        if span is None:
            issues.append(
                ValidationIssue(
                    "unresolved_source_span",
                    f"prerequisites.{edge.id}.source_quote",
                    "Quote does not resolve on the stated page of the normalized syllabus text.",
                )
            )

    if len(issues) > 50:
        issues = issues[:50]
        issues.append(
            ValidationIssue(
                "too_many_errors", "graph", "More than 50 validation errors; showing first 50."
            )
        )
    return issues


def _span_to_data(
    span: SourceSpan | None, document: SourceDocument, path: str, issues: list[ValidationIssue]
) -> None:
    if span is None:
        return
    # A span quote is verbatim syllabus text, not generated content. Only the
    # generated fields are content-checked; React escapes quotes on display.
    if span.document_id != document.id:
        issues.append(
            ValidationIssue("foreign_span", path, "Source span belongs to another document.")
        )
        return
    page = next((p for p in document.pages if p.page_number == span.page_number), None)
    if page is None or span.char_start < page.char_start or span.char_end > page.char_end:
        issues.append(
            ValidationIssue("span_out_of_page", path, "Source span is outside its stated page.")
        )
        return
    if document.normalized_text[span.char_start : span.char_end] != span.quote:
        issues.append(
            ValidationIssue("span_mismatch", path, "Source span does not match normalized text.")
        )
    if hashlib.sha256(span.quote.encode("utf-8")).hexdigest() != span.text_hash:
        issues.append(ValidationIssue("span_hash_mismatch", path, "Source span hash is invalid."))


def validate_version(
    session: Session, version, document: SourceDocument, settings: Settings
) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    nodes = list(
        session.scalars(
            select(ConceptNode)
            .options(selectinload(ConceptNode.source_span))
            .where(ConceptNode.graph_version_id == version.id)
        ).all()
    )
    edges = list(
        session.scalars(
            select(ConceptEdge)
            .options(selectinload(ConceptEdge.source_span))
            .where(ConceptEdge.graph_version_id == version.id)
        ).all()
    )

    node_data = [
        NodeData(
            id=node.id,
            kind=node.kind,
            parent_id=node.parent_id,
            title=node.title,
            description=node.description,
            origin=node.origin,
        )
        for node in nodes
    ]
    edge_data = [
        EdgeData(
            id=edge.id,
            prerequisite_node_id=edge.prerequisite_node_id,
            dependent_node_id=edge.dependent_node_id,
            rationale=edge.rationale,
            origin=edge.origin,
            status=edge.status,
        )
        for edge in edges
    ]
    _validate_structure(node_data, edge_data, settings, issues)

    for node in nodes:
        path = f"concepts.{node.id}.source_span"
        if node.origin == "analyst" and node.source_span_id is None:
            issues.append(
                ValidationIssue(
                    "missing_provenance", path, "Analyst concepts require a source span."
                )
            )
        _span_to_data(node.source_span, document, path, issues)
    for edge in edges:
        path = f"prerequisites.{edge.id}.source_span"
        if edge.origin == "analyst" and edge.source_span_id is None:
            issues.append(
                ValidationIssue("missing_provenance", path, "Analyst edges require a source span.")
            )
        _span_to_data(edge.source_span, document, path, issues)

    if len(issues) > 50:
        issues = issues[:50]
        issues.append(
            ValidationIssue(
                "too_many_errors", "graph", "More than 50 validation errors; showing first 50."
            )
        )
    return issues


def ensure_valid(issues: Iterable[ValidationIssue]) -> None:
    values = list(issues)
    if values:
        raise GraphValidationError(values)
