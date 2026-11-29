"""Strict schema for the Syllabus Analyst LLM role.

This is a *proposal*. Every item is still checked by deterministic validation
before any part of it is persisted.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ConceptKind = Literal["unit", "topic", "subtopic", "concept"]


class AnalystModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ProposedConcept(AnalystModel):
    id: str = Field(pattern=r"^[a-z][a-z0-9_-]{1,63}$")
    kind: ConceptKind
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=2000)
    parent_id: str | None
    source_page: int = Field(ge=1, le=1000)
    source_quote: str = Field(min_length=3, max_length=1000)
    confidence: float = Field(ge=0, le=1)


class ProposedPrerequisite(AnalystModel):
    id: str = Field(pattern=r"^[a-z][a-z0-9_-]{1,63}$")
    prerequisite_id: str = Field(pattern=r"^[a-z][a-z0-9_-]{1,63}$")
    dependent_id: str = Field(pattern=r"^[a-z][a-z0-9_-]{1,63}$")
    rationale: str = Field(min_length=1, max_length=1000)
    confidence: float = Field(ge=0, le=1)
    source_page: int = Field(ge=1, le=1000)
    source_quote: str = Field(min_length=3, max_length=1000)


class ProposedGraph(AnalystModel):
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1, max_length=2000)
    concepts: list[ProposedConcept] = Field(min_length=1, max_length=150)
    prerequisites: list[ProposedPrerequisite] = Field(max_length=400)
