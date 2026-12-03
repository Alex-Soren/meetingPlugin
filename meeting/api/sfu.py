"""SFU 节点路由：注册/心跳返回 ack（阶段 4 接入 Redis 注册表与池调度）。"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter

from meeting.config import get_settings
from meeting.schemas.base import MeetingResponse
from meeting.schemas.sfu import HeartbeatAck, RegisterNodeParams, SFUStatus

router = APIRouter(prefix="/mcs-api/sfu", tags=["sfu"])


@router.post("/register", response_model=MeetingResponse[HeartbeatAck])
async def register_node(params: RegisterNodeParams) -> MeetingResponse[HeartbeatAck]:
    return MeetingResponse(data=HeartbeatAck(server_time=datetime.now(UTC)))


@router.post("/heartbeat", response_model=MeetingResponse[HeartbeatAck])
async def heartbeat(status: SFUStatus) -> MeetingResponse[HeartbeatAck]:
    return MeetingResponse(data=HeartbeatAck(server_time=datetime.now(UTC)))


@router.get("/nodes", response_model=MeetingResponse[list[SFUStatus]])
async def list_nodes() -> MeetingResponse[list[SFUStatus]]:
    nodes = [
        SFUStatus(
            name=node.name,
            api_url=node.api_url,
            ws_url=node.ws_url,
            metrics_url=node.metrics_url,
            online=True,
            update_time=datetime.now(UTC),
        )
        for node in get_settings().livekit.nodes
    ]
    return MeetingResponse(data=nodes)
