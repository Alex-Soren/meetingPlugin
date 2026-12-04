"""纪要表：需要历史查询时落库（否则仅 Redis TTL）。"""

from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class Summary(Base, TimestampMixin):
    """结构化会议纪要；不设会议外键，允许会议数据清理后保留纪要。"""

    __tablename__ = "summary"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 关联会议号，用于按会议查询历史。
    room_num: Mapped[str] = mapped_column(String(32), index=True)
    # 结构化 JSON：标题、摘要、议题、决定、待办。
    content: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # 生成该纪要使用的模型名。
    model: Mapped[str] = mapped_column(String(64), default="")
