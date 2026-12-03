"""SFU 节点与负载契约。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class NodeCapacity(BaseModel):
    rooms: int = 200
    participants: int = 1000
    publishers: int = 500
    tx_mbps: int = 2000
    rx_mbps: int = 2000


class SFUStatus(BaseModel):
    """节点状态：静态信息 + 从官方 RoomService/Prometheus 换算的负载。"""

    name: str
    id: str = ""
    api_url: str = ""
    ws_url: str = ""
    metrics_url: str = ""
    rooms: int = 0
    participants: int = 0
    publishers: int = 0
    load: float = 0.0
    cpu_load: float = 0.0
    net_load: float = 0.0
    mem_load: float = 0.0
    limit_type: str = ""
    limit_load: float = 0.0
    online: bool = False
    draining: bool = False
    capacity: NodeCapacity | None = None
    update_time: datetime | None = None


class DrainParams(BaseModel):
    name: str
    draining: bool = True


class HeartbeatAck(BaseModel):
    ok: bool = True
    server_time: datetime | None = None


class WebhookResult(BaseModel):
    ok: bool = True
    event: str = ""


class RegisterNodeParams(BaseModel):
    name: str
    api_url: str
    ws_url: str
    metrics_url: str
    capacity: NodeCapacity = Field(default_factory=NodeCapacity)
