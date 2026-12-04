"""SFU 节点表：静态登记（动态负载在 Redis）。"""

from __future__ import annotations

from typing import Any

from sqlalchemy import JSON, Boolean, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class SFUNode(Base, TimestampMixin):
    """节点静态配置；实时在线状态/负载由 NodeRegistry 维护。"""

    __tablename__ = "sfu_node"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 节点名，对应 config.yaml 的 livekit.nodes[].name。
    name: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    # LiveKit API 凭据；生产应由密钥管理注入。
    api_key: Mapped[str] = mapped_column(String(128), default="")
    secret_key: Mapped[str] = mapped_column(String(128), default="")
    # 控制面与客户端访问地址。
    api_url: Mapped[str] = mapped_column(String(256), default="")
    ws_url: Mapped[str] = mapped_column(String(256), default="")
    # 官方 Prometheus 指标地址，供监控/调度辅助。
    metrics_url: Mapped[str] = mapped_column(String(256), default="")
    # 容量 JSON：房间数/参与者/发布者/带宽。
    capacity: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # 是否允许参与调度。
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
