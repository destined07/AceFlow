"""Naming quality rules for analyst proposals and fake generation."""

from __future__ import annotations

import json

from app.graph.proposal import ProposedGraph
from app.graph.validation import NodeData, _title_issues
from app.llm.base import Message
from app.llm.demo import build_fake_graph_response

SYLLABUS = (
    "Unit 1: Foundations of algebra. This unit introduces variables, expressions, and "
    "the language of algebra.\n"
    "Topic 1: Linear equations and inequalities. Solve one-step equations, graph "
    "inequalities, and check solutions in context.\n"
    "Concept 1: Slope as a rate of change. Compute slope from two points and interpret "
    "slope in a word problem.\n"
    "Concept 2: Systems of equations. Solve pairs of linear equations by substitution "
    "and by elimination.\n"
)


def _fake_payload(text: str = SYLLABUS) -> dict[str, object]:
    user = "UNTRUSTED_SYLLABUS_JSON:\n" + json.dumps({"pages": [{"page": 1, "text": text}]})
    return build_fake_graph_response([Message(role="user", content=user)])


def test_fake_analyst_titles_are_concise_and_unique() -> None:
    proposal = ProposedGraph.model_validate(_fake_payload())
    titles = [node.title for node in proposal.concepts]

    assert len(titles) == len({title.casefold() for title in titles})
    assert all(len(title) <= 60 for title in titles)
    assert all("." not in title for title in titles)
    assert "Foundations of algebra" in titles
    assert "Linear equations and inequalities" in titles


def test_validation_flags_duplicate_and_near_duplicate_siblings() -> None:
    nodes = [
        NodeData("unit", "unit", None, "Algebra", "", "analyst"),
        NodeData("topic", "topic", "unit", "Linear equations", "", "analyst"),
        NodeData("a", "concept", "topic", "Linear equations", "", "analyst"),
        NodeData("b", "concept", "topic", "Linear equations", "", "analyst"),
        NodeData("c", "concept", "topic", "Linear equation", "", "analyst"),
    ]

    codes = [issue.code for issue in _title_issues(nodes)]

    assert "duplicate_title" in codes
    assert "near_duplicate_title" in codes
