"""会议表：一房一 SFU，sfu_id 直接落会议行（无需映射表）。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class Meeting(Base, TimestampMixin):
    """一场会议的持久化状态；媒体状态不在此表。"""

    __tablename__ = "meeting"

    # 数据库内部主键；对外使用 room_num。
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 会议号，全局唯一，用于入会/展示。
    room_num: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    # 会议名称（展示用）。
    name: Mapped[str] = mapped_column(String(128), default="")
    # 可选会议密码；空串表示无密码。
    password: Mapped[str] = mapped_column(String(64), default="")
    # 人数上限；0 表示使用全局配置。
    max_participants: Mapped[int] = mapped_column(Integer, default=0)
    # 房间级策略 JSON：成员权限、字幕开关、自动开麦/摄像头上限等。
    attributes: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # 0=未开始（预约） 1=进行中 2=已结束/已取消。
    status: Mapped[int] = mapped_column(Integer, default=0, index=True)
    # 创建者/主持人身份 ID，主持人鉴权以此为准。
    creator_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    # 创建者昵称快照，只用于展示。
    creator_name: Mapped[str] = mapped_column(String(128), default="")
    # 承载该会议的 SFU 节点名；预约会议首次入会时写入。
    sfu_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    # 预约计划时间；普通会议可为空。
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # 实际开始/结束时间，用于统计时长与重启对账。
    actual_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    actual_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # 预约会议是否允许主持人在开始前加入。
    allow_join_before_host: Mapped[bool] = mapped_column(Boolean, default=True)
