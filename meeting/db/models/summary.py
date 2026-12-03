"""纪要表：需要历史查询时落库（否则仅 Redis TTL）。"""

from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class Summary(Base, TimestampMixin):
    __tablename__ = "summary"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_num: Mapped[str] = mapped_column(String(32), index=True)
    content: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    model: Mapped[str] = mapped_column(String(64), default="")
