"""SFU 节点表：静态登记（动态负载在 Redis）。"""

from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Boolean, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class SFUNode(Base, TimestampMixin):
    __tablename__ = "sfu_node"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    api_key: Mapped[str] = mapped_column(String(128), default="")
    secret_key: Mapped[str] = mapped_column(String(128), default="")
    api_url: Mapped[str] = mapped_column(String(256), default="")
    ws_url: Mapped[str] = mapped_column(String(256), default="")
    metrics_url: Mapped[str] = mapped_column(String(256), default="")
    capacity: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
