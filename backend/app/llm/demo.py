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
    r"(?:^|\s)(?P<kind>unit|module|chapter|topic|subtopic|concept)\s+\d+[A-Za-z]?\s*[:\.\-\)]?\s*",
    re.IGNORECASE,
)
_TAG_RE = re.compile(r"<[^>]*>")
_CLAUSE_RE = re.compile(r"[.;:!?]")
_TRAILING_WORDS = {"and", "or", "but", "to", "of", "in", "the"}
_MAX_TITLE_WORDS = 6
_MAX_TITLE_CHARS = 56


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


def _concise_title(value: str, fallback: str) -> str:
    """Turn a syllabus clause into a short technical label, not a copied sentence."""
    cleaned = _TAG_RE.sub(" ", value)
    clause = _CLAUSE_RE.split(cleaned, maxsplit=1)[0]
    words = re.sub(r"\s+", " ", clause).strip(" .:,-").split()
    words = words[:_MAX_TITLE_WORDS]
    while words and words[-1].casefold() in _TRAILING_WORDS:
        words.pop()
    title = " ".join(words).strip(" .:,-")
    if len(title) > _MAX_TITLE_CHARS:
        title = title[:_MAX_TITLE_CHARS].rsplit(" ", 1)[0].strip(" .:,-")
    return title or fallback


def _without_parent(title: str, parent_title: str) -> str:
    prefix = f"{parent_title} "
    if title.casefold().startswith(prefix.casefold()):
        return title[len(prefix) :].strip(" .:,-") or title
    return title


def _unique_title(
    preferred: str,
    alternate: str,
    fallback: str,
    used: set[str],
) -> str:
    for candidate in (preferred, alternate, fallback):
        if candidate and candidate.casefold() not in used:
            used.add(candidate.casefold())
            return candidate
    numbered = f"{fallback} {len(used) + 1}"
    used.add(numbered.casefold())
    return numbered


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
            body = _snippet(text, match.end(), limit=120)
            if len(body) >= 8:
                candidates.append((page_number, match.group("kind").casefold(), body))
        if len(candidates) >= 8:
            break

    used_titles: set[str] = set()
    unit_body = next((body for _, kind, body in candidates if kind == "unit"), first_text)
    unit_title = _unique_title(
        _concise_title(unit_body, "Course overview"),
        _safe_title(unit_body, "Course overview")[:56],
        "Course overview",
        used_titles,
    )
    concepts.append(
        {
            "id": "unit-root",
            "kind": "unit",
            "title": unit_title,
            "description": "A fixed overview node produced by the deterministic fake analyst.",
            "parent_id": None,
            "source_page": first_page,
            "source_quote": unit_quote,
            "confidence": 0.8,
        }
    )

    topics = [item for item in candidates if item[1] in {"module", "chapter", "topic", "subtopic"}]
    if not topics:
        topics = [(first_page, "topic", unit_body)]

    topic_ids: list[str] = []
    concept_ids: list[str] = []
    for index, (page_number, _kind, body) in enumerate(topics[:8], start=1):
        topic_id = f"topic-{index}"
        topic_title = _unique_title(
            _concise_title(body, f"Topic {index}"),
            _safe_title(body, f"Topic {index}")[:56],
            f"Topic {index}",
            used_titles,
        )
        concepts.append(
            {
                "id": topic_id,
                "kind": "topic",
                "title": topic_title,
                "description": "A fixed topic node produced by the deterministic fake analyst.",
                "parent_id": "unit-root",
                "source_page": page_number,
                "source_quote": body[:240],
                "confidence": 0.75,
            }
        )
        topic_ids.append(topic_id)

        sentences = _sentences(body)
        skill = (
            _without_parent(_concise_title(sentences[1], f"Skill {index}"), topic_title)
            if len(sentences) > 1
            else ""
        )
        concept_title = _unique_title(
            skill or f"{topic_title} skills",
            _concise_title(body, f"Concept {index}"),
            f"Concept {index}",
            used_titles,
        )
        concept_id = f"concept-{index}"
        concepts.append(
            {
                "id": concept_id,
                "kind": "concept",
                "title": concept_title,
                "description": "A testable skill identified from the syllabus text.",
                "parent_id": topic_id,
                "source_page": page_number,
                "source_quote": body[:240],
                "confidence": 0.7,
            }
        )
        concept_ids.append(concept_id)

    for index, (page_number, _kind, body) in enumerate(
        (item for item in candidates if item[1] == "concept"), start=1
    ):
        if len(concept_ids) >= 8:
            break
        title = _unique_title(
            _concise_title(body, f"Skill {index}"),
            _safe_title(body, f"Skill {index}")[:56],
            f"Skill {index}",
            used_titles,
        )
        concept_id = f"concept-{len(concept_ids) + 1}"
        parent_id = topic_ids[-1] if topic_ids else "unit-root"
        concepts.append(
            {
                "id": concept_id,
                "kind": "concept",
                "title": title,
                "description": "A testable skill identified from the syllabus text.",
                "parent_id": parent_id,
                "source_page": page_number,
                "source_quote": body[:240],
                "confidence": 0.7,
            }
        )
        concept_ids.append(concept_id)

    if not concept_ids:
        snippets = _sentences(first_text)[:4]
        if len(snippets) < 2:
            chunks = [first_text[i : i + 100] for i in range(0, min(len(first_text), 400), 100)]
            snippets = [chunk for chunk in chunks if len(chunk.strip()) >= 20][:4]
        if len(snippets) < 2:
            snippets = [unit_quote, unit_quote]
        for index, quote in enumerate(snippets, start=1):
            concept_id = f"concept-{index}"
            concepts.append(
                {
                    "id": concept_id,
                    "kind": "concept",
                    "title": _unique_title(
                        _concise_title(quote, f"Skill {index}"),
                        f"Skill {index}",
                        f"Concept {index}",
                        used_titles,
                    ),
                    "description": "A testable skill identified from the syllabus text.",
                    "parent_id": topic_ids[-1] if topic_ids else "unit-root",
                    "source_page": first_page,
                    "source_quote": quote[:240],
                    "confidence": 0.7,
                }
            )
            concept_ids.append(concept_id)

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
        "title": _concise_title(first_text, "Generated concept graph"),
        "summary": "Deterministic fake analyst graph built from the supplied syllabus text.",
        "concepts": concepts,
        "prerequisites": edges,
    }
