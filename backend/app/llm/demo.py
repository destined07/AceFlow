"""Deterministic fake Syllabus Analyst response for local/demo runs.

This is deliberately mechanical. It exists so the default `fake` provider can
complete the full workflow without a network call; tests that need exact graph
shapes register their own response with `FakeLLMClient`.
"""

from __future__ import annotations

import json
import re
from typing import Any

from .base import Message

_MARKER = "UNTRUSTED_SYLLABUS_JSON"
_HEADING_RE = re.compile(
    r"(?:^|\s)(?:unit|module|chapter|topic)\s+\d+[A-Za-z]?\s*[:\.\-\)]?\s*", re.IGNORECASE
)
_TAG_RE = re.compile(r"<[^>]*>")


def _pages_from_messages(messages: list[Message]) -> list[dict[str, Any]]:
    user = next((m.content for m in reversed(messages) if m.role == "user"), "")
    if _MARKER not in user:
        return []
    raw = user.split(_MARKER, 1)[1].lstrip(":\n")
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return []
    pages = payload.get("pages") if isinstance(payload, dict) else None
    if not isinstance(pages, list):
        return []
    return [p for p in pages if isinstance(p, dict) and isinstance(p.get("text"), str)]


def _safe_title(value: str, fallback: str) -> str:
    cleaned = _TAG_RE.sub(" ", value)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .:-")
    return cleaned[:180] or fallback


def _snippet(text: str, start: int = 0, limit: int = 240) -> str:
    piece = text[start : start + limit].strip()
    if len(piece) >= 8:
        return piece
    return text[: min(len(text), 240)].strip()


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+", text)
    return [part.strip() for part in parts if len(part.strip()) >= 20]


def build_fake_graph_response(messages: list[Message]) -> dict[str, Any]:
    pages = _pages_from_messages(messages)
    usable = [(int(p.get("page", 1)), str(p["text"])) for p in pages if str(p["text"]).strip()]
    if not usable:
        raise RuntimeError("Fake analyst received no usable page text")

    first_page, first_text = usable[0]
    unit_quote = _snippet(first_text, limit=120)
    concepts: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []

    candidates: list[tuple[int, str, str]] = []
    for page_number, text in usable:
        for match in _HEADING_RE.finditer(text):
            title = _snippet(text, match.end(), limit=120)
            if len(title) >= 8:
                candidates.append((page_number, match.group(0).strip(), title))
        if len(candidates) >= 8:
            break

    if len(candidates) >= 2:
        concepts.append(
            {
                "id": "unit-root",
                "kind": "unit",
                "title": _safe_title(candidates[0][2], "Course overview")[:120],
                "description": "A fixed overview node produced by the deterministic fake analyst.",
                "parent_id": None,
                "source_page": first_page,
                "source_quote": unit_quote,
                "confidence": 0.8,
            }
        )
        for index, (page_number, _heading, body) in enumerate(candidates[:8], start=1):
            concepts.append(
                {
                    "id": f"topic-{index}",
                    "kind": "topic",
                    "title": _safe_title(body, f"Topic {index}")[:120],
                    "description": "A fixed topic node produced by the deterministic fake analyst.",
                    "parent_id": "unit-root",
                    "source_page": page_number,
                    "source_quote": body[:240],
                    "confidence": 0.75,
                }
            )
            concepts.append(
                {
                    "id": f"concept-{index}",
                    "kind": "concept",
                    "title": _safe_title(body, f"Concept {index}")[:120],
                    "description": "A testable skill identified from the syllabus text.",
                    "parent_id": f"topic-{index}",
                    "source_page": page_number,
                    "source_quote": body[:240],
                    "confidence": 0.7,
                }
            )
    else:
        concepts.append(
            {
                "id": "unit-root",
                "kind": "unit",
                "title": "Course overview",
                "description": "A fixed overview node produced by the deterministic fake analyst.",
                "parent_id": None,
                "source_page": first_page,
                "source_quote": unit_quote,
                "confidence": 0.8,
            }
        )
        concepts.append(
            {
                "id": "topic-1",
                "kind": "topic",
                "title": "Syllabus topics",
                "description": "A fixed topic node produced by the deterministic fake analyst.",
                "parent_id": "unit-root",
                "source_page": first_page,
                "source_quote": _snippet(first_text, limit=160),
                "confidence": 0.75,
            }
        )
        snippets = _sentences(first_text)[:4]
        if len(snippets) < 2:
            chunks = [first_text[i : i + 100] for i in range(0, min(len(first_text), 400), 100)]
            snippets = [chunk for chunk in chunks if len(chunk.strip()) >= 20][:4]
        if len(snippets) < 2:
            snippets = [unit_quote, unit_quote]
        for index, quote in enumerate(snippets, start=1):
            concepts.append(
                {
                    "id": f"concept-{index}",
                    "kind": "concept",
                    "title": _safe_title(quote, f"Concept {index}")[:120],
                    "description": "A testable skill identified from the syllabus text.",
                    "parent_id": "topic-1",
                    "source_page": first_page,
                    "source_quote": quote[:240],
                    "confidence": 0.7,
                }
            )

    concept_ids = [node["id"] for node in concepts if node["kind"] == "concept"]
    for index in range(len(concept_ids) - 1):
        edges.append(
            {
                "id": f"edge-{index + 1}",
                "prerequisite_id": concept_ids[index],
                "dependent_id": concept_ids[index + 1],
                "rationale": "The later concept follows the earlier one in the syllabus sequence.",
                "confidence": 0.6,
                "source_page": first_page,
                "source_quote": unit_quote[:240],
            }
        )

    return {
        "title": _safe_title(first_text[:100], "Generated concept graph"),
        "summary": "Deterministic fake analyst graph built from the supplied syllabus text.",
        "concepts": concepts,
        "prerequisites": edges,
    }
