"""initial schema: meeting / sfu_node / summary / user

Revision ID: 0001
Revises:
Create Date: 2026-12-03
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "meeting",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("room_num", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("password", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("max_participants", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("attributes", sa.JSON(), nullable=False),
        sa.Column("status", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("creator_id", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("sfu_id", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("scheduled_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scheduled_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("actual_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("actual_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("allow_join_before_host", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("room_num", name="uq_meeting_room_num"),
    )
    op.create_index("ix_meeting_status", "meeting", ["status"])
    op.create_index("ix_meeting_creator_id", "meeting", ["creator_id"])
    op.create_index("ix_meeting_sfu_id", "meeting", ["sfu_id"])

    op.create_table(
        "sfu_node",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("api_key", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("secret_key", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("api_url", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("ws_url", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("metrics_url", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("capacity", sa.JSON(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("name", name="uq_sfu_node_name"),
    )

    op.create_table(
        "summary",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("room_num", sa.String(length=32), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("model", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_summary_room_num", "summary", ["room_num"])

    op.create_table(
        "user",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("password_hash", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="member"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("username", name="uq_user_username"),
    )


def downgrade() -> None:
    op.drop_table("user")
    op.drop_index("ix_summary_room_num", table_name="summary")
    op.drop_table("summary")
    op.drop_table("sfu_node")
    op.drop_index("ix_meeting_sfu_id", table_name="meeting")
    op.drop_index("ix_meeting_creator_id", table_name="meeting")
    op.drop_index("ix_meeting_status", table_name="meeting")
    op.drop_table("meeting")
