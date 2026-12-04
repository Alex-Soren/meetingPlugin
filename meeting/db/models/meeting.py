"""会议表：一房一 SFU，sfu_id 直接落会议行（无需映射表）。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class Meeting(Base, TimestampMixin):
    __tablename__ = "meeting"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_num: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(128), default="")
    password: Mapped[str] = mapped_column(String(64), default="")
    max_participants: Mapped[int] = mapped_column(Integer, default=0)
    attributes: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[int] = mapped_column(Integer, default=0, index=True)  # 0未开始 1进行中 2已结束
    creator_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    creator_name: Mapped[str] = mapped_column(String(128), default="")
    sfu_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    actual_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    actual_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    allow_join_before_host: Mapped[bool] = mapped_column(Boolean, default=True)
