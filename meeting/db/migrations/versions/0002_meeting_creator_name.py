"""会议创建者昵称：用于列表/JoinInfo/顶栏展示，不参与鉴权。

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-04

说明：
- 身份仍以 meeting.creator_id 为准，creator_name 只是展示快照。
- 存量行通过 server_default 回填空串，避免历史数据破坏 NOT NULL。
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 新增创建者昵称快照；主持人移交/改名时由业务层同步。
    op.add_column(
        "meeting",
        sa.Column("creator_name", sa.String(length=128), nullable=False, server_default=""),
    )


def downgrade() -> None:
    # 回滚只删除展示字段，不影响 creator_id 鉴权。
    op.drop_column("meeting", "creator_name")
