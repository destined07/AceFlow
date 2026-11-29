"""Curriculum graph API models."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from ..graph.proposal import ConceptKind


class ValidationIssueOut(BaseModel):
    code: str
    path: str
    message: str


class ValidationOut(BaseModel):
    valid: bool
    issues: list[ValidationIssueOut]


class SourceSpanOut(BaseModel):
    id: str
    page_number: int
    char_start: int
    char_end: int
    quote: str


class NodeOut(BaseModel):
    id: str
    kind: ConceptKind
    title: str
    description: str
    parent_id: str | None
    confidence: float
    origin: Literal["analyst", "user"]
    order_index: int
    source_span: SourceSpanOut | None


class EdgeOut(BaseModel):
    id: str
    prerequisite_node_id: str
    dependent_node_id: str
    rationale: str
    confidence: float
    origin: Literal["analyst", "user"]
    status: Literal["proposed", "accepted", "rejected"]
    source_span: SourceSpanOut | None


class VersionOut(BaseModel):
    id: str
    version_number: int
    status: Literal["draft", "published"]
    published_at: datetime | None
    created_at: datetime


class DocumentBrief(BaseModel):
    id: str
    filename: str
    page_count: int


class GraphOut(BaseModel):
    id: str
    title: str
    status: Literal["draft", "published", "archived"]
    document: DocumentBrief | None
    published_version_number: int | None
    version: VersionOut
    nodes: list[NodeOut]
    edges: list[EdgeOut]
    validation: ValidationOut


class GraphSummaryOut(BaseModel):
    id: str
    title: str
    status: Literal["draft", "published", "archived"]
    document_filename: str | None
    draft_version_number: int | None
    published_version_number: int | None
    node_count: int
    updated_at: datetime


class NodeCreateIn(BaseModel):
    kind: ConceptKind
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=2000)
    parent_id: str | None = None
    order_index: int = Field(default=0, ge=0, le=10_000)


class NodeUpdateIn(BaseModel):
    kind: ConceptKind | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, min_length=1, max_length=2000)
    parent_id: str | None = None
    order_index: int | None = Field(default=None, ge=0, le=10_000)

    @model_validator(mode="after")
    def at_least_one_field(self) -> NodeUpdateIn:
        if not self.model_fields_set:
            raise ValueError("at least one field must be supplied")
        return self


class EdgeCreateIn(BaseModel):
    prerequisite_node_id: str = Field(min_length=1, max_length=36)
    dependent_node_id: str = Field(min_length=1, max_length=36)
    rationale: str = Field(min_length=1, max_length=1000)
    confidence: float = Field(default=1.0, ge=0, le=1)


class EdgeUpdateIn(BaseModel):
    rationale: str | None = Field(default=None, min_length=1, max_length=1000)
    confidence: float | None = Field(default=None, ge=0, le=1)
    status: Literal["proposed", "accepted"] | None = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> EdgeUpdateIn:
        if not self.model_fields_set:
            raise ValueError("at least one field must be supplied")
        return self
