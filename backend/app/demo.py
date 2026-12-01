"""Isolated demo workspace backed by a reserved, non-login user.

The demo principal is an ordinary user row so every existing owner-scoped API
works unchanged. It has an unusable password, cannot be registered or logged
into, and reset deletes only this row (cascading its documents/graphs/jobs).
"""

from __future__ import annotations

import secrets
import shutil
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings
from .graph.service import create_document, load_graph, persist_generated_graph, publish_draft
from .models import ConceptEdge, CurriculumGraph, GraphVersion, User, utcnow
from .security import hash_password
from .syllabus.extract import extract_pasted_text

DEMO_USER_ID = "00000000-0000-4000-8000-000000000001"
DEMO_GENERATION_JOB_ID = "demo-seeded-graph-0001"

DEMO_SYLLABUS = (
    "Unit 1: Data structures. A data structure organizes information for efficient "
    "access and modification.\n"
    "Topic 1: Linear structures. Arrays, linked lists, stacks, and queues support "
    "sequential processing.\n"
    "Concept 1: Array indexing. Access elements by position and reason about "
    "constant-time lookup.\n"
    "Concept 2: Linked list traversal. Follow node references from the head to visit "
    "each element.\n"
    "Topic 2: Tree structures. Trees organize hierarchical data with root, parent, and "
    "child nodes.\n"
    "Concept 3: Binary search trees. Insert and search values using ordering rules at "
    "each node.\n"
    "Concept 4: Tree traversals. Visit nodes with preorder, inorder, and postorder "
    "strategies.\n"
    "Topic 3: Graph algorithms. Graphs model relationships with vertices and edges.\n"
    "Concept 5: Breadth-first search. Explore neighbors level by level from a starting "
    "vertex.\n"
    "Concept 6: Depth-first search. Follow one branch as far as possible before "
    "backtracking.\n"
)

_UNIT_QUOTE = "A data structure organizes information for efficient access and modification."
_LINEAR_QUOTE = "Arrays, linked lists, stacks, and queues support sequential processing."
_ARRAY_QUOTE = "Access elements by position and reason about constant-time lookup."
_LINKED_QUOTE = "Follow node references from the head to visit each element."
_TREE_QUOTE = "Trees organize hierarchical data with root, parent, and child nodes."
_BST_QUOTE = "Insert and search values using ordering rules at each node."
_TRAVERSAL_QUOTE = "Visit nodes with preorder, inorder, and postorder strategies."
_GRAPH_QUOTE = "Graphs model relationships with vertices and edges."
_BFS_QUOTE = "Explore neighbors level by level from a starting vertex."
_DFS_QUOTE = "Follow one branch as far as possible before backtracking."


def _concept(
    identifier: str,
    kind: str,
    title: str,
    description: str,
    quote: str,
    *,
    parent_id: str | None = None,
) -> dict[str, Any]:
    return {
        "id": identifier,
        "kind": kind,
        "title": title,
        "description": description,
        "parent_id": parent_id,
        "source_page": 1,
        "source_quote": quote,
        "confidence": 0.9,
    }


def _edge(
    identifier: str, prerequisite_id: str, dependent_id: str, rationale: str, quote: str
) -> dict[str, Any]:
    return {
        "id": identifier,
        "prerequisite_id": prerequisite_id,
        "dependent_id": dependent_id,
        "rationale": rationale,
        "confidence": 0.85,
        "source_page": 1,
        "source_quote": quote,
    }


DEMO_PROPOSAL: dict[str, Any] = {
    "title": "Demo · Data structures foundations",
    "summary": "A synthetic syllabus used by the AceFlow guided demo.",
    "concepts": [
        _concept("unit", "unit", "Data structures", _UNIT_QUOTE, _UNIT_QUOTE),
        _concept(
            "linear",
            "topic",
            "Linear structures",
            "Sequential data organization.",
            _LINEAR_QUOTE,
            parent_id="unit",
        ),
        _concept(
            "array-indexing",
            "concept",
            "Array indexing",
            "Access items by numeric position.",
            _ARRAY_QUOTE,
            parent_id="linear",
        ),
        _concept(
            "linked-traversal",
            "concept",
            "Linked list traversal",
            "Follow references from node to node.",
            _LINKED_QUOTE,
            parent_id="linear",
        ),
        _concept(
            "trees",
            "topic",
            "Tree structures",
            "Hierarchical data organization.",
            _TREE_QUOTE,
            parent_id="unit",
        ),
        _concept(
            "binary-search-trees",
            "concept",
            "Binary search trees",
            "Search using ordered child nodes.",
            _BST_QUOTE,
            parent_id="trees",
        ),
        _concept(
            "tree-traversals",
            "concept",
            "Tree traversals",
            "Visit every node in a defined order.",
            _TRAVERSAL_QUOTE,
            parent_id="trees",
        ),
        _concept(
            "graphs",
            "topic",
            "Graph algorithms",
            "Reason about connected relationships.",
            _GRAPH_QUOTE,
            parent_id="unit",
        ),
        _concept(
            "breadth-first",
            "concept",
            "Breadth-first search",
            "Explore neighbors level by level.",
            _BFS_QUOTE,
            parent_id="graphs",
        ),
        _concept(
            "depth-first",
            "concept",
            "Depth-first search",
            "Follow branches before backtracking.",
            _DFS_QUOTE,
            parent_id="graphs",
        ),
    ],
    "prerequisites": [
        _edge(
            "edge-1",
            "array-indexing",
            "linked-traversal",
            "Both use ordered sequential access.",
            _LINEAR_QUOTE,
        ),
        _edge(
            "edge-2",
            "linked-traversal",
            "tree-traversals",
            "Traversal extends reference-following to branches.",
            _TREE_QUOTE,
        ),
        _edge(
            "edge-3",
            "array-indexing",
            "binary-search-trees",
            "Indexing motivates ordered tree search.",
            _TREE_QUOTE,
        ),
        _edge(
            "edge-4",
            "binary-search-trees",
            "breadth-first",
            "Graph search builds on ordered search.",
            _GRAPH_QUOTE,
        ),
        _edge(
            "edge-5",
            "tree-traversals",
            "depth-first",
            "Depth-first search generalizes tree traversal.",
            _GRAPH_QUOTE,
        ),
    ],
}


def is_demo_email(settings: Settings, email: str) -> bool:
    return email.strip().casefold() == settings.demo_email.strip().casefold()


def ensure_demo_user(session: Session, settings: Settings) -> User:
    user = session.get(User, DEMO_USER_ID)
    if user is None:
        user = User(
            id=DEMO_USER_ID,
            email=settings.demo_email.strip().lower(),
            password_hash=hash_password(secrets.token_urlsafe(48)),
            is_demo=True,
        )
        session.add(user)
        session.commit()
    return user


def seed_demo_workspace(session: Session, user: User, settings: Settings) -> CurriculumGraph:
    """Create a published example graph owned solely by the demo user."""
    from .graph.proposal import ProposedGraph

    proposal = ProposedGraph.model_validate(DEMO_PROPOSAL)
    extracted = extract_pasted_text(
        text=DEMO_SYLLABUS,
        title="Demo DSA syllabus",
        settings=settings,
        filename="demo-syllabus.txt",
    )
    document = create_document(session, owner_id=user.id, extracted=extracted)
    result = persist_generated_graph(
        session,
        document=document,
        owner_id=user.id,
        title=proposal.title,
        proposal=proposal,
        generation_job_id=DEMO_GENERATION_JOB_ID,
        settings=settings,
    )
    edges = session.scalars(
        select(ConceptEdge).join(GraphVersion).where(GraphVersion.graph_id == result["graph_id"])
    ).all()
    for edge in edges:
        edge.status = "accepted"
        edge.updated_at = utcnow()
    session.commit()
    graph = load_graph(session, result["graph_id"], user.id)
    publish_draft(session, graph=graph, owner_id=user.id, settings=settings)
    return graph


def reset_demo_workspace(session: Session, settings: Settings) -> User:
    """Replace only the reserved demo principal and its data with a clean seed."""
    existing = session.get(User, DEMO_USER_ID)
    if existing is not None:
        session.delete(existing)
        session.commit()
    # Video rows cascade with the demo user; remove their persisted MP4 files too.
    shutil.rmtree(settings.video_media_dir / DEMO_USER_ID, ignore_errors=True)
    user = ensure_demo_user(session, settings)
    seed_demo_workspace(session, user, settings)
    return user
