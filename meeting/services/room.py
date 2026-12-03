"""会议业务：建房/入会/结束/查询与主持人转交（一房一 SFU）。"""

from __future__ import annotations

import secrets
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.config import LiveKitNode, get_settings
from meeting.core.errors import ConflictError, ForbiddenError, NotFoundError, UnavailableError
from meeting.db.models import Meeting
from meeting.schemas.room import (
    CloseRoomParams,
    CreateRoomParams,
    HostTransferParams,
    JoinInfo,
    JoinRoomParams,
    MuteAllParams,
    RemoveParticipantParams,
    RoomAttributes,
    RoomInfo,
)
from meeting.schemas.sfu import SFUStatus
from meeting.services import livekit as livekit_service
from meeting.services.scheduler import select_node


def _gen_room_num(digits: int) -> str:
    return "".join(str(secrets.randbelow(10)) for _ in range(digits))


def _node(sfu_id: str) -> LiveKitNode:
    node = livekit_service.find_node(sfu_id)
    if node is None:
        raise UnavailableError(f"sfu node not found: {sfu_id}")
    return node


def _room_attributes(meeting: Meeting) -> RoomAttributes:
    try:
        return RoomAttributes.model_validate(meeting.attributes or {})
    except (TypeError, ValueError):
        return RoomAttributes()


async def _pick_room_num(session: AsyncSession) -> str:
    digits = get_settings().room.num_digits
    for _ in range(20):
        candidate = _gen_room_num(digits)
        existing = await session.scalar(select(Meeting.id).where(Meeting.room_num == candidate))
        if existing is None:
            return candidate
    raise ConflictError("room number exhausted")


async def create_room(session: AsyncSession, params: CreateRoomParams) -> JoinInfo:
    settings = get_settings()
    statuses = [
        SFUStatus(
            name=node.name,
            api_url=node.api_url,
            ws_url=node.ws_url,
            metrics_url=node.metrics_url,
            online=True,
        )
        for node in settings.livekit.nodes
    ]
    selected = select_node(statuses, settings.room.sfu_strategy)
    if selected is None:
        raise UnavailableError("no online sfu node")
    node = _node(selected.name)

    room_num = await _pick_room_num(session)
    creator_id = params.creator_id or f"user-{secrets.token_hex(4)}"
    attributes = params.attributes
    max_participants = params.max_participants or settings.room.max_participants

    await livekit_service.create_room(
        node,
        room_num,
        metadata=livekit_service.room_metadata(attributes.model_dump()),
        empty_timeout=settings.room.empty_timeout,
        max_participants=max_participants,
    )

    now = datetime.now(UTC)
    meeting = Meeting(
        room_num=room_num,
        name=params.name,
        password=params.password,
        max_participants=max_participants,
        attributes=attributes.model_dump(),
        status=1,
        creator_id=creator_id,
        sfu_id=node.name,
        scheduled_start=params.scheduled_start,
        scheduled_end=params.scheduled_end,
        actual_start=now,
        allow_join_before_host=params.allow_join_before_host,
    )
    session.add(meeting)
    await session.commit()
    await session.refresh(meeting)

    token = livekit_service.build_join_token(room_num, creator_id, is_host=True, attributes={"isHost": "true"})
    return JoinInfo(
        room_num=room_num,
        room_name=meeting.name,
        identity=creator_id,
        user_id=creator_id,
        sfu_ws_url=node.ws_url,
        token=token,
        attributes=attributes,
        is_host=True,
    )


async def join_room(session: AsyncSession, params: JoinRoomParams) -> JoinInfo:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None or meeting.status == 2:
        raise NotFoundError("room not found")
    if meeting.password and params.password != meeting.password:
        raise ForbiddenError("invalid room password")

    node = _node(meeting.sfu_id)
    is_host = bool(params.user_id) and params.user_id == meeting.creator_id
    token = livekit_service.build_join_token(
        meeting.room_num,
        params.user_id,
        is_host=is_host,
        attributes={"isHost": "true"} if is_host else None,
    )
    return JoinInfo(
        room_num=meeting.room_num,
        room_name=meeting.name,
        identity=params.user_id,
        user_id=params.user_id,
        sfu_ws_url=node.ws_url,
        token=token,
        attributes=_room_attributes(meeting),
        is_host=is_host,
    )


async def close_room(session: AsyncSession, params: CloseRoomParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    if meeting.creator_id and params.user_id != meeting.creator_id:
        raise ForbiddenError("only host can close room")

    node = _node(meeting.sfu_id)
    await livekit_service.delete_room(node, meeting.room_num)

    meeting.status = 2
    meeting.actual_end = datetime.now(UTC)
    await session.commit()
    return True


async def get_room(session: AsyncSession, room_num: str) -> RoomInfo:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    return RoomInfo(
        room_num=meeting.room_num,
        name=meeting.name,
        status=meeting.status,
        creator_id=meeting.creator_id,
        sfu_id=meeting.sfu_id,
        max_participants=meeting.max_participants,
        attributes=_room_attributes(meeting),
        created_at=meeting.created_at,
    )


async def finish_room_by_event(session: AsyncSession, room_num: str) -> None:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None or meeting.status == 2:
        return
    meeting.status = 2
    meeting.actual_end = datetime.now(UTC)
    await session.commit()


async def transfer_host(session: AsyncSession, room_num: str) -> str | None:
    """主持人离开时，把最早入会且非隐藏的成员提升为主持人。"""
    if not get_settings().room.auto_transfer_host:
        return None
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None:
        return None
    node = livekit_service.find_node(meeting.sfu_id)
    if node is None:
        return None

    participants = await livekit_service.list_participants(node, room_num)
    candidates = [
        participant
        for participant in participants
        if participant.identity != meeting.creator_id and not participant.permission.hidden
    ]
    if not candidates:
        return None

    new_host = min(candidates, key=lambda p: p.joined_at_ms or p.joined_at or 0)
    await livekit_service.update_participant_attributes(node, room_num, new_host.identity, {"isHost": "true"})
    meeting.creator_id = new_host.identity
    await session.commit()
    return new_host.identity


async def handle_participant_left(session: AsyncSession, room_num: str, identity: str) -> str | None:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None or identity != meeting.creator_id:
        return None
    return await transfer_host(session, room_num)


def room_attributes_dict(meeting: Meeting) -> dict[str, Any]:
    return _room_attributes(meeting).model_dump()


def _require_host(meeting: Meeting, user_id: str) -> None:
    if meeting.creator_id and user_id != meeting.creator_id:
        raise ForbiddenError("only host can perform this action")


async def transfer_host_to(session: AsyncSession, params: HostTransferParams) -> bool:
    """主持人主动把主持权移交给指定成员，并同步 DB 与 attributes。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)
    if params.target_id == meeting.creator_id:
        return True

    node = _node(meeting.sfu_id)
    try:
        await livekit_service.update_participant_attributes(
            node, meeting.room_num, params.target_id, {"isHost": "true"}
        )
        await livekit_service.update_participant_attributes(node, meeting.room_num, params.user_id, {"isHost": "false"})
    except Exception as exc:  # noqa: BLE001 - 目标可能已离会
        raise NotFoundError("target participant not found") from exc

    meeting.creator_id = params.target_id
    await session.commit()
    return True


async def mute_all(session: AsyncSession, params: MuteAllParams) -> bool:
    """主持人对除自己外的所有成员静音麦克风。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)

    node = _node(meeting.sfu_id)
    participants = await livekit_service.list_participants(node, meeting.room_num)
    for participant in participants:
        if participant.identity == meeting.creator_id or participant.permission.hidden:
            continue
        await livekit_service.mute_participant_mic(node, meeting.room_num, participant.identity)
    return True


async def remove_participant(session: AsyncSession, params: RemoveParticipantParams) -> bool:
    """主持人移除指定成员。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)
    if params.target_id == params.user_id:
        raise ForbiddenError("cannot remove yourself")

    node = _node(meeting.sfu_id)
    await livekit_service.remove_participant(node, meeting.room_num, params.target_id)
    return True
