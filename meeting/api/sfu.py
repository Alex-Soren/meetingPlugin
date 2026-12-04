"""SFU 节点路由：注册/心跳/列表 + 官方 webhook 验签与事件处理。"""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request
from livekit import api
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.api.deps import require_admin
from meeting.config import get_settings
from meeting.core.errors import UnauthorizedError
from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
from meeting.schemas.sfu import (
    DrainParams,
    HeartbeatAck,
    RegisterNodeParams,
    SFUStatus,
    WebhookResult,
)
from meeting.services import room as room_service
from meeting.services.registry import get_registry

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/mcs-api/sfu", tags=["SFU"])


@router.post("/register", response_model=MeetingResponse[HeartbeatAck], summary="注册 SFU 节点")
async def register_node(
    params: RegisterNodeParams, _claims: dict[str, object] = Depends(require_admin)
) -> MeetingResponse[HeartbeatAck]:
    return MeetingResponse(data=HeartbeatAck(server_time=datetime.now(UTC)))


@router.post("/heartbeat", response_model=MeetingResponse[HeartbeatAck], summary="SFU 心跳")
async def heartbeat(
    status: SFUStatus, _claims: dict[str, object] = Depends(require_admin)
) -> MeetingResponse[HeartbeatAck]:
    return MeetingResponse(data=HeartbeatAck(server_time=datetime.now(UTC)))


@router.get("/nodes", response_model=MeetingResponse[list[SFUStatus]], summary="查询 SFU 节点")
async def list_nodes(_claims: dict[str, object] = Depends(require_admin)) -> MeetingResponse[list[SFUStatus]]:
    return MeetingResponse(data=get_registry().snapshot())


@router.post("/drain", response_model=MeetingResponse[dict[str, bool]], summary="设置节点排空")
async def drain_node(
    params: DrainParams, _claims: dict[str, object] = Depends(require_admin)
) -> MeetingResponse[dict[str, bool]]:
    """标记节点 drain：不再接新房间；既有房间不受影响。"""
    ok = get_registry().set_draining(params.name, params.draining)
    return MeetingResponse(data={"draining": ok})


@router.post("/webhook", response_model=MeetingResponse[WebhookResult], summary="接收 LiveKit 事件")
async def webhook(request: Request, session: AsyncSession = Depends(get_session)) -> MeetingResponse[WebhookResult]:
    """接收官方 LiveKit webhook：验签后处理 room_finished / participant_left。"""
    body = (await request.body()).decode("utf-8")
    auth_token = request.headers.get("Authorization", "")
    settings = get_settings()
    receiver = api.WebhookReceiver(api.TokenVerifier(settings.livekit.api_key, settings.livekit.api_secret))
    try:
        event = receiver.receive(body, auth_token)
    except Exception as exc:  # noqa: BLE001 - 任何验签失败都按未授权处理
        raise UnauthorizedError("invalid webhook signature") from exc

    event_name = str(event.event)
    room_name = event.room.name if event.room is not None else ""
    logger.info("livekit webhook: event=%s room=%s", event_name, room_name)
    if room_name:
        if event_name == "room_finished":
            await room_service.finish_room_by_event(session, room_name)
        elif event_name == "participant_left" and event.participant is not None:
            await room_service.handle_participant_left(session, room_name, event.participant.identity)
    return MeetingResponse(data=WebhookResult(event=event_name))
