"""Deterministic validation of untrusted analyst proposals."""

from __future__ import annotations

import pytest
from phase1_helpers import (
    SYLLABUS,
    base_concepts,
    concept,
    extracted_text,
    prerequisite,
    proposal_from,
)
from pydantic import ValidationError
from sqlalchemy import Engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.graph.service import create_document, load_document
from app.graph.validation import (
    ValidationIssue,
    ensure_valid,
    resolve_span,
    validate_proposal,
    validate_version,
)
from app.models import SourceDocument, User, new_id
from app.syllabus.text import normalize_text


def _document(engine: Engine, settings: Settings, text: str = SYLLABUS) -> SourceDocument:
    session = sessionmaker(bind=engine, expire_on_commit=False)()
    session.add(User(id=new_id(), email=f"{new_id()}@example.com", password_hash="test"))
    session.commit()
    owner_id = session.scalars(select(User.id)).first()
    assert owner_id is not None
    created = create_document(session, owner_id=owner_id, extracted=extracted_text(settings, text))
    document = load_document(session, created.id, owner_id)
    session.close()
    return document


def _codes(issues: list[ValidationIssue]) -> set[str]:
    return {issue.code for issue in issues}


def test_schema_rejects_unknown_fields_and_invalid_values() -> None:
    bad = base_concepts()
    bad[0]["unexpected"] = "extra"
    with pytest.raises(ValidationError):
        proposal_from(bad)

    bad = base_concepts()
    bad[1]["confidence"] = 1.2
    with pytest.raises(ValidationError):
        proposal_from(bad)

    bad = base_concepts()
    bad[1]["kind"] = "module"
    with pytest.raises(ValidationError):
        proposal_from(bad)


def test_duplicate_ids_invalid_refs_and_self_edges_are_reported(
    engine: Engine, settings: Settings
) -> None:
    document = _document(engine, settings)
    concepts = base_concepts()
    concepts.append(dict(concepts[1]))
    proposal = proposal_from(
        concepts,
        [
            prerequisite("edge-self", prerequisite_id="limits", dependent_id="limits"),
            prerequisite("edge-missing", prerequisite_id="not-there", dependent_id="continuity"),
        ],
    )
    codes = _codes(validate_proposal(proposal, document, settings))
    assert {"duplicate_node_id", "self_edge", "invalid_edge_reference"} <= codes
    assert len(proposal.concepts) == 5, "invalid items must be reported, not silently dropped"


def test_cycle_and_self_edge_are_rejected(engine: Engine, settings: Settings) -> None:
    document = _document(engine, settings)
    concepts = [
        concept(
            "limits",
            title="Limits",
            quote="Limits describe the value approached by a function.",
            description="Recognize a limiting value.",
        ),
        concept(
            "continuity",
            title="Continuity",
            quote="Continuity requires the limit to equal the function value.",
            description="Connect limits to function values.",
        ),
        concept(
            "derivatives",
            title="Derivatives",
            quote="A derivative measures an instantaneous rate of change.",
            description="Compute a rate of change.",
        ),
    ]
    proposal = proposal_from(
        concepts,
        [
            prerequisite(
                "edge-1",
                prerequisite_id="limits",
                dependent_id="continuity",
                quote=SYLLABUS[:120],
            ),
            prerequisite(
                "edge-2",
                prerequisite_id="continuity",
                dependent_id="limits",
                quote=SYLLABUS[:120],
            ),
            prerequisite(
                "edge-self",
                prerequisite_id="derivatives",
                dependent_id="derivatives",
                quote=SYLLABUS[:120],
            ),
        ],
    )
    codes = _codes(validate_proposal(proposal, document, settings))
    assert {"prerequisite_cycle", "self_edge"} <= codes


def test_invalid_hierarchy_and_orphans_are_rejected(engine: Engine, settings: Settings) -> None:
    document = _document(engine, settings)
    concepts = [
        concept("unit-root", kind="unit", parent_id="bad-parent", quote=SYLLABUS[:120]),
        concept("topic-1", kind="topic", parent_id="concept-1"),
        concept("concept-1", parent_id=None),
        concept("orphan-branch", kind="subtopic", parent_id="missing"),
    ]
    proposal = proposal_from(concepts)
    codes = _codes(validate_proposal(proposal, document, settings))
    assert {
        "unit_has_parent",
        "invalid_hierarchy",
        "missing_parent",
        "invalid_parent",
    } <= codes


def test_hierarchy_cycle_and_depth_are_bounded(engine: Engine, settings: Settings) -> None:
    document = _document(engine, settings)
    concepts = [
        concept("unit-root", kind="unit", parent_id=None, quote=SYLLABUS[:120]),
        concept("topic-1", kind="topic", parent_id="concept-1"),
        concept("concept-1", parent_id="topic-1"),
    ]
    strict = settings.model_copy(update={"graph_max_depth": 2})
    codes = _codes(validate_proposal(proposal_from(concepts), document, strict))
    assert "hierarchy_cycle" in codes

    deeper = [
        concept("unit-root", kind="unit", parent_id=None, quote=SYLLABUS[:120]),
        concept("topic-1", kind="topic", parent_id="unit-root"),
        concept("subtopic-1", kind="subtopic", parent_id="topic-1"),
        concept("concept-1", parent_id="subtopic-1"),
    ]
    codes = _codes(validate_proposal(proposal_from(deeper), document, strict))
    assert "hierarchy_too_deep" in codes


def test_spans_resolve_after_whitespace_normalization(engine: Engine, settings: Settings) -> None:
    document = _document(engine, settings)
    span = resolve_span(document, 1, "Limits   describe\n the  value approached")
    assert span is not None
    assert span.quote == "Limits describe the value approached"
    assert document.normalized_text[span.char_start : span.char_end] == span.quote
    assert resolve_span(document, 2, "anything") is None
    assert resolve_span(document, 1, "not in the syllabus") is None


def test_unresolved_span_html_and_executable_content_are_rejected(
    engine: Engine, settings: Settings
) -> None:
    document = _document(engine, settings)
    concepts = base_concepts()
    concepts[1]["source_quote"] = "a quote that is definitely absent"
    concepts[2]["title"] = "<script>alert(1)</script>"
    proposal = proposal_from(
        concepts,
        [
            prerequisite(
                "edge-html",
                rationale="javascript:alert(1) <!-- bad -->",
            )
        ],
    )
    codes = _codes(validate_proposal(proposal, document, settings))
    assert {"unresolved_source_span", "html_content", "executable_content"} <= codes


def test_verbatim_markup_in_syllabus_is_provenance_not_executable(
    engine: Engine, settings: Settings
) -> None:
    document = _document(
        engine,
        settings,
        f"{SYLLABUS} Web unit: <script>alert(1)</script> appears as literal text.",
    )
    concepts = base_concepts()
    concepts[1]["source_quote"] = "<script>alert(1)</script>"
    issues = validate_proposal(proposal_from(concepts), document, settings)
    assert issues == []
    assert "html_content" not in _codes(issues)


def test_graph_size_limits_are_enforced(engine: Engine, settings: Settings) -> None:
    document = _document(engine, settings)
    strict = settings.model_copy(update={"graph_max_nodes": 2, "graph_max_edges": 0})
    proposal = proposal_from(base_concepts(), [prerequisite("edge-1")])
    codes = _codes(validate_proposal(proposal, document, strict))
    assert {"graph_too_large", "graph_too_many_edges"} <= codes


def test_ensure_valid_raises_actionable_issue_list() -> None:
    issues = [ValidationIssue("self_edge", "prerequisites.e1", "Cannot be self-prerequisite.")]
    with pytest.raises(Exception) as exc:
        ensure_valid(issues)
    assert exc.value.as_dict()["issues"][0]["code"] == "self_edge"
    assert validate_version  # imported for API consumers; version tests live in test_phase1_api.py


def test_normalize_text_removes_control_characters() -> None:
    assert normalize_text("a\x00b\u00a0c\n\nd") == "a b c d"
