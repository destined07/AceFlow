"""Add concept video projects, clips, and persistent render metadata.

Revision ID: 0004_video_generation
Revises: 0003_demo_principal
Create Date: 2026-12-01
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0004_video_generation"
down_revision: str | None = "0003_demo_principal"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "video_projects",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "owner_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "graph_id",
            sa.String(length=36),
            sa.ForeignKey("curriculum_graphs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "graph_version_id",
            sa.String(length=36),
            sa.ForeignKey("graph_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "concept_id",
            sa.String(length=36),
            sa.ForeignKey("concept_nodes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("concept_title", sa.String(length=200), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("active_key", sa.String(length=200), nullable=True),
        sa.Column("plan_job_id", sa.String(length=36), nullable=True),
        sa.Column("plan", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("active_key", name="uq_video_projects_active_key"),
    )
    op.create_index("ix_video_projects_owner_id", "video_projects", ["owner_id"], unique=False)
    op.create_index("ix_video_projects_graph_id", "video_projects", ["graph_id"], unique=False)
    op.create_index(
        "ix_video_projects_graph_version_id",
        "video_projects",
        ["graph_version_id"],
        unique=False,
    )
    op.create_index("ix_video_projects_concept_id", "video_projects", ["concept_id"], unique=False)
    op.create_index("ix_video_projects_status", "video_projects", ["status"], unique=False)
    op.create_index(
        "ix_video_projects_owner_created",
        "video_projects",
        ["owner_id", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_video_projects_concept_version",
        "video_projects",
        ["owner_id", "graph_id", "graph_version_id", "concept_id"],
        unique=False,
    )

    op.create_table(
        "video_clips",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "project_id",
            sa.String(length=36),
            sa.ForeignKey("video_projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("objective", sa.Text(), nullable=False),
        sa.Column("narration", sa.Text(), nullable=False),
        sa.Column("visual_plan", sa.Text(), nullable=False),
        sa.Column("duration_seconds", sa.Float(), nullable=False),
        sa.Column("manim_source", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("output_filename", sa.String(length=120), nullable=True),
        sa.Column("output_bytes", sa.Integer(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("render_count", sa.Integer(), nullable=False),
        sa.Column("render_job_id", sa.String(length=36), nullable=True),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("project_id", "position", name="uq_video_clip_position"),
    )
    op.create_index("ix_video_clips_project_id", "video_clips", ["project_id"], unique=False)
    op.create_index("ix_video_clips_status", "video_clips", ["status"], unique=False)
    op.create_index(
        "ix_video_clips_project_status",
        "video_clips",
        ["project_id", "status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_video_clips_project_status", table_name="video_clips")
    op.drop_index("ix_video_clips_status", table_name="video_clips")
    op.drop_index("ix_video_clips_project_id", table_name="video_clips")
    op.drop_table("video_clips")

    op.drop_index("ix_video_projects_concept_version", table_name="video_projects")
    op.drop_index("ix_video_projects_owner_created", table_name="video_projects")
    op.drop_index("ix_video_projects_status", table_name="video_projects")
    op.drop_index("ix_video_projects_concept_id", table_name="video_projects")
    op.drop_index("ix_video_projects_graph_version_id", table_name="video_projects")
    op.drop_index("ix_video_projects_graph_id", table_name="video_projects")
    op.drop_index("ix_video_projects_owner_id", table_name="video_projects")
    op.drop_table("video_projects")
