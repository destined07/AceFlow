"""Phase 1: syllabus documents, concept graphs, versions, and jobs owner.

Revision ID: 0002_phase1
Revises: 0001_initial
Create Date: 2026-11-30
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_phase1"
down_revision: str | None = "0001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("jobs", recreate="always") as batch_op:
        batch_op.add_column(sa.Column("owner_id", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_jobs_owner_id", "users", ["owner_id"], ["id"], ondelete="CASCADE"
        )
        batch_op.create_index("ix_jobs_owner_id", ["owner_id"], unique=False)

    op.create_table(
        "source_documents",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "owner_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False),
        sa.Column("extractor", sa.String(length=80), nullable=False),
        sa.Column("extractor_version", sa.String(length=40), nullable=False),
        sa.Column("text_sha256", sa.String(length=64), nullable=False),
        sa.Column("char_count", sa.Integer(), nullable=False),
        sa.Column("normalized_text", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_source_documents_owner_id", "source_documents", ["owner_id"], unique=False)
    op.create_index("ix_source_documents_sha256", "source_documents", ["sha256"], unique=False)
    op.create_index(
        "ix_source_documents_owner_created",
        "source_documents",
        ["owner_id", "created_at"],
        unique=False,
    )

    op.create_table(
        "source_pages",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "document_id",
            sa.String(length=36),
            sa.ForeignKey("source_documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("text_sha256", sa.String(length=64), nullable=False),
        sa.UniqueConstraint("document_id", "page_number", name="uq_source_page"),
    )
    op.create_index("ix_source_pages_document_id", "source_pages", ["document_id"], unique=False)

    op.create_table(
        "source_spans",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "document_id",
            sa.String(length=36),
            sa.ForeignKey("source_documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("char_start", sa.Integer(), nullable=False),
        sa.Column("char_end", sa.Integer(), nullable=False),
        sa.Column("text_hash", sa.String(length=64), nullable=False),
        sa.Column("quote", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_source_spans_document_id", "source_spans", ["document_id"], unique=False)

    op.create_table(
        "curriculum_graphs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "owner_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "document_id",
            sa.String(length=36),
            sa.ForeignKey("source_documents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("published_version_id", sa.String(length=36), nullable=True),
        sa.Column("generation_job_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("generation_job_id", name="uq_curriculum_graphs_generation_job"),
    )
    op.create_index(
        "ix_curriculum_graphs_owner_id", "curriculum_graphs", ["owner_id"], unique=False
    )
    op.create_index(
        "ix_curriculum_graphs_document_id", "curriculum_graphs", ["document_id"], unique=False
    )
    op.create_index("ix_curriculum_graphs_status", "curriculum_graphs", ["status"], unique=False)
    op.create_table(
        "graph_versions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "graph_id",
            sa.String(length=36),
            sa.ForeignKey("curriculum_graphs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "created_by",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("based_on_version_id", sa.String(length=36), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("published_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("graph_id", "version_number", name="uq_graph_version_number"),
    )
    op.create_index("ix_graph_versions_graph_id", "graph_versions", ["graph_id"], unique=False)
    op.create_index("ix_graph_versions_created_by", "graph_versions", ["created_by"], unique=False)
    op.create_index("ix_graph_versions_status", "graph_versions", ["status"], unique=False)
    op.create_index(
        "ix_graph_versions_graph_status",
        "graph_versions",
        ["graph_id", "status"],
        unique=False,
    )

    op.create_table(
        "concept_nodes",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "graph_version_id",
            sa.String(length=36),
            sa.ForeignKey("graph_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "parent_id",
            sa.String(length=36),
            sa.ForeignKey("concept_nodes.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "source_span_id",
            sa.String(length=36),
            sa.ForeignKey("source_spans.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("origin", sa.String(length=20), nullable=False),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index(
        "ix_concept_nodes_graph_version_id", "concept_nodes", ["graph_version_id"], unique=False
    )
    op.create_index("ix_concept_nodes_kind", "concept_nodes", ["kind"], unique=False)
    op.create_index("ix_concept_nodes_parent_id", "concept_nodes", ["parent_id"], unique=False)
    op.create_index(
        "ix_concept_nodes_version_parent",
        "concept_nodes",
        ["graph_version_id", "parent_id"],
        unique=False,
    )
    op.create_index(
        "ix_concept_nodes_version_order",
        "concept_nodes",
        ["graph_version_id", "order_index"],
        unique=False,
    )

    op.create_table(
        "concept_edges",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "graph_version_id",
            sa.String(length=36),
            sa.ForeignKey("graph_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "prerequisite_node_id",
            sa.String(length=36),
            sa.ForeignKey("concept_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "dependent_node_id",
            sa.String(length=36),
            sa.ForeignKey("concept_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column(
            "source_span_id",
            sa.String(length=36),
            sa.ForeignKey("source_spans.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("origin", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint(
            "graph_version_id",
            "prerequisite_node_id",
            "dependent_node_id",
            name="uq_concept_edge_pair",
        ),
    )
    op.create_index(
        "ix_concept_edges_graph_version_id", "concept_edges", ["graph_version_id"], unique=False
    )
    op.create_index(
        "ix_concept_edges_prerequisite_node_id",
        "concept_edges",
        ["prerequisite_node_id"],
        unique=False,
    )
    op.create_index(
        "ix_concept_edges_dependent_node_id",
        "concept_edges",
        ["dependent_node_id"],
        unique=False,
    )
    op.create_index("ix_concept_edges_status", "concept_edges", ["status"], unique=False)
    op.create_index(
        "ix_concept_edges_version_status",
        "concept_edges",
        ["graph_version_id", "status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_concept_edges_version_status", table_name="concept_edges")
    op.drop_index("ix_concept_edges_status", table_name="concept_edges")
    op.drop_index("ix_concept_edges_dependent_node_id", table_name="concept_edges")
    op.drop_index("ix_concept_edges_prerequisite_node_id", table_name="concept_edges")
    op.drop_index("ix_concept_edges_graph_version_id", table_name="concept_edges")
    op.drop_table("concept_edges")

    op.drop_index("ix_concept_nodes_version_order", table_name="concept_nodes")
    op.drop_index("ix_concept_nodes_version_parent", table_name="concept_nodes")
    op.drop_index("ix_concept_nodes_parent_id", table_name="concept_nodes")
    op.drop_index("ix_concept_nodes_kind", table_name="concept_nodes")
    op.drop_index("ix_concept_nodes_graph_version_id", table_name="concept_nodes")
    op.drop_table("concept_nodes")

    op.drop_index("ix_graph_versions_graph_status", table_name="graph_versions")
    op.drop_index("ix_graph_versions_status", table_name="graph_versions")
    op.drop_index("ix_graph_versions_created_by", table_name="graph_versions")
    op.drop_index("ix_graph_versions_graph_id", table_name="graph_versions")
    op.drop_table("graph_versions")

    op.drop_index("ix_curriculum_graphs_status", table_name="curriculum_graphs")
    op.drop_index("ix_curriculum_graphs_document_id", table_name="curriculum_graphs")
    op.drop_index("ix_curriculum_graphs_owner_id", table_name="curriculum_graphs")
    op.drop_table("curriculum_graphs")

    op.drop_index("ix_source_spans_document_id", table_name="source_spans")
    op.drop_table("source_spans")

    op.drop_index("ix_source_pages_document_id", table_name="source_pages")
    op.drop_table("source_pages")

    op.drop_index("ix_source_documents_owner_created", table_name="source_documents")
    op.drop_index("ix_source_documents_sha256", table_name="source_documents")
    op.drop_index("ix_source_documents_owner_id", table_name="source_documents")
    op.drop_table("source_documents")

    with op.batch_alter_table("jobs", recreate="always") as batch_op:
        batch_op.drop_index("ix_jobs_owner_id")
        batch_op.drop_constraint("fk_jobs_owner_id", type_="foreignkey")
        batch_op.drop_column("owner_id")
