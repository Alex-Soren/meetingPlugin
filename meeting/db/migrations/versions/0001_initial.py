"""初始库表：会议 / SFU 节点 / 纪要 / 用户。

Revision ID: 0001
Revises:
Create Date: 2026-12-03

说明：
- 本迁移只创建控制面需要的四张表；媒体状态在 LiveKit，动态负载在 Redis。
- 所有时间列使用带时区的时间戳，避免部署在不同时区时出现偏移。
- downgrade 按依赖逆序删除，保证可回滚。
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Alembic 版本链：初始迁移没有前置版本。
revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 会议主表：一行代表一场会议，sfu_id 直接记录当前承载节点。
    op.create_table(
        "meeting",
        # 自增主键，仅数据库内部使用；对外使用 room_num。
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        # 会议号：对外展示/入会使用，全局唯一。
        sa.Column("room_num", sa.String(length=32), nullable=False),
        # 会议名称，仅用于展示。
        sa.Column("name", sa.String(length=128), nullable=False, server_default=""),
        # 可选会议密码；为空表示无密码。
        sa.Column("password", sa.String(length=64), nullable=False, server_default=""),
        # 人数上限；0 表示使用全局 room.max_participants。
        sa.Column("max_participants", sa.Integer(), nullable=False, server_default="0"),
        # 房间级策略 JSON（成员权限、字幕开关、自动开麦/摄像头上限等）。
        sa.Column("attributes", sa.JSON(), nullable=False),
        # 0=未开始（预约） 1=进行中 2=已结束/已取消。
        sa.Column("status", sa.Integer(), nullable=False, server_default="0"),
        # 创建者/主持人身份 ID；主持人鉴权以此为准。
        sa.Column("creator_id", sa.String(length=64), nullable=False, server_default=""),
        # 承载该会议的 SFU 节点名；预约会议在首次入会时才写入。
        sa.Column("sfu_id", sa.String(length=64), nullable=False, server_default=""),
        # 预约开始/结束时间；普通会议可为空。
        sa.Column("scheduled_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scheduled_end", sa.DateTime(timezone=True), nullable=True),
        # 实际开始/结束时间，用于统计时长和重启对账。
        sa.Column("actual_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("actual_end", sa.DateTime(timezone=True), nullable=True),
        # 预约会议是否允许主持人到会前加入。
        sa.Column("allow_join_before_host", sa.Boolean(), nullable=False, server_default=sa.true()),
        # 记录创建/更新时间，由 TimestampMixin 维护。
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("room_num", name="uq_meeting_room_num"),
    )
    # 按状态、创建者、承载节点查询会议列表/恢复房间时使用。
    op.create_index("ix_meeting_status", "meeting", ["status"])
    op.create_index("ix_meeting_creator_id", "meeting", ["creator_id"])
    op.create_index("ix_meeting_sfu_id", "meeting", ["sfu_id"])

    # SFU 节点静态配置表；实时负载由 NodeRegistry 从 LiveKit 拉取，不落库。
    op.create_table(
        "sfu_node",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        # 节点唯一名称，和 config.yaml 的 livekit.nodes[].name 对应。
        sa.Column("name", sa.String(length=64), nullable=False),
        # LiveKit API 凭据；生产应从密钥管理系统注入，避免入库。
        sa.Column("api_key", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("secret_key", sa.String(length=128), nullable=False, server_default=""),
        # 控制面/客户端访问地址。
        sa.Column("api_url", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("ws_url", sa.String(length=256), nullable=False, server_default=""),
        # 官方 Prometheus 指标地址，监控和调度辅助使用。
        sa.Column("metrics_url", sa.String(length=256), nullable=False, server_default=""),
        # 节点容量 JSON（房间/参与者/发布者/带宽），调度器据此计算负载。
        sa.Column("capacity", sa.JSON(), nullable=False),
        # 是否允许参与调度；drain 等运行时状态在 registry/Redis 中维护。
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("name", name="uq_sfu_node_name"),
    )

    # 会议纪要表：Redis 是短期缓存，本表用于需要长期查询的场景。
    op.create_table(
        "summary",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        # 关联会议号；不设外键，允许会议记录清理后保留纪要。
        sa.Column("room_num", sa.String(length=32), nullable=False),
        # 结构化纪要 JSON（标题、摘要、议题、决定、待办）。
        sa.Column("content", sa.JSON(), nullable=False),
        # 生成纪要使用的模型名，便于追踪质量/成本。
        sa.Column("model", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    # 按会议号查询历史纪要。
    op.create_index("ix_summary_room_num", "summary", ["room_num"])

    # 用户表：仅用于 JWT 鉴权，不保存会议内临时参与者。
    op.create_table(
        "user",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("username", sa.String(length=64), nullable=False),
        # Argon2 哈希；禁止存明文密码。
        sa.Column("password_hash", sa.String(length=256), nullable=False, server_default=""),
        # admin / host / member；具体权限由接口层校验。
        sa.Column("role", sa.String(length=32), nullable=False, server_default="member"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("username", name="uq_user_username"),
    )


def downgrade() -> None:
    # 按 upgrade 的逆序删除：先删有索引依赖的表，再删主表。
    op.drop_table("user")
    op.drop_index("ix_summary_room_num", table_name="summary")
    op.drop_table("summary")
    op.drop_table("sfu_node")
    op.drop_index("ix_meeting_sfu_id", table_name="meeting")
    op.drop_index("ix_meeting_creator_id", table_name="meeting")
    op.drop_index("ix_meeting_status", table_name="meeting")
    op.drop_table("meeting")
