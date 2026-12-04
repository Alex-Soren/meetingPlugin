"""会议业务：建房/入会/结束/查询与主持人转交（一房一 SFU）。"""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime
from typing import Any

from livekit import api
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.config import LiveKitNode, get_settings
from meeting.core import security
from meeting.core.errors import ConflictError, ForbiddenError, NotFoundError, UnavailableError
from meeting.core.redis import get_redis
from meeting.db.models import Meeting
from meeting.schemas.room import (
    CancelScheduleParams,
    CloseRoomParams,
    CreateRoomParams,
    HostTransferParams,
    JoinInfo,
    JoinRoomParams,
    MuteAllParams,
    MuteParticipantParams,
    RemoveParticipantParams,
    RenameParticipantParams,
    RoomAttributes,
    RoomInfo,
    RoomMember,
    ScheduleRoomParams,
    UpdateRoomAttributesParams,
    UpdateScheduleParams,
)
from meeting.services import livekit as livekit_service
from meeting.services.registry import get_registry
from meeting.services.scheduler import select_node

logger = logging.getLogger(__name__)


def _gen_room_num(digits: int) -> str:
    return "".join(str(secrets.randbelow(10)) for _ in range(digits))


def _node(sfu_id: str) -> LiveKitNode:
    node = livekit_service.find_node(sfu_id)
    if node is None:
        raise UnavailableError(f"sfu node not found: {sfu_id}")
    return node


def _public_ws(node: LiveKitNode) -> str:
    """返回浏览器可连接的 LiveKit 地址；集群内地址只用于服务端调用。"""
    return node.public_ws_url or node.ws_url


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
    # 未显式指定人数时用全局上限参与调度，避免把大房间塞进剩余容量不足的节点。
    max_participants = params.max_participants or settings.room.max_participants
    selected = select_node(
        get_registry().snapshot(),
        settings.room.sfu_strategy,
        max_participants,
    )
    if selected is None:
        raise UnavailableError("no sfu node with enough capacity")
    node = _node(selected.name)

    room_num = await _pick_room_num(session)
    creator_id = params.creator_id or f"user-{secrets.token_hex(4)}"
    creator_name = params.creator_name.strip() or creator_id
    attributes = params.attributes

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
        name=params.name.strip(),
        password=params.password,
        max_participants=max_participants,
        attributes=attributes.model_dump(),
        status=1,
        creator_id=creator_id,
        creator_name=creator_name,
        sfu_id=node.name,
        scheduled_start=_as_utc(params.scheduled_start),
        scheduled_end=_as_utc(params.scheduled_end),
        actual_start=now,
        allow_join_before_host=params.allow_join_before_host,
    )
    session.add(meeting)
    try:
        await session.commit()
    except IntegrityError as exc:
        # 并发抢到同一会议号：回滚并删除刚建的空房间，避免幽灵房。
        await session.rollback()
        await livekit_service.delete_room(node, room_num)
        raise ConflictError("room number conflict, please retry") from exc
    await session.refresh(meeting)

    token = livekit_service.build_join_token(
        room_num,
        creator_id,
        name=creator_name,
        is_host=True,
        attributes={"isHost": "true", "userId": creator_id},
    )
    host_token = security.issue_room_token(creator_id, room_num, host=True, purpose="host")
    session_token = security.issue_room_token(creator_id, room_num, host=True)
    return JoinInfo(
        room_num=room_num,
        room_name=meeting.name,
        identity=creator_id,
        user_id=creator_id,
        user_name=creator_name,
        sfu_ws_url=_public_ws(node),
        token=token,
        attributes=attributes,
        is_host=True,
        max_participants=max_participants,
        actual_start=meeting.actual_start,
        session_token=session_token,
        host_token=host_token,
    )


def _room_info(meeting: Meeting, *, host_token: str = "") -> RoomInfo:
    return RoomInfo(
        room_num=meeting.room_num,
        name=meeting.name,
        status=meeting.status,
        creator_id=meeting.creator_id,
        creator_name=meeting.creator_name,
        has_password=bool(meeting.password),
        sfu_id=meeting.sfu_id,
        max_participants=meeting.max_participants,
        attributes=_room_attributes(meeting),
        scheduled_start=meeting.scheduled_start,
        scheduled_end=meeting.scheduled_end,
        actual_start=meeting.actual_start,
        actual_end=meeting.actual_end,
        created_at=meeting.created_at,
        host_token=host_token,
    )


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=UTC)


async def _ensure_started(session: AsyncSession, meeting: Meeting, *, is_host: bool) -> None:
    """预约会议在首次入会时创建 LiveKit 房间并置为进行中。

    `allow_join_before_host=False` 时只允许主持人先入会，普通成员必须等主持人到场，
    与“计划开始时间”无关。
    """
    if meeting.status == 1 and meeting.sfu_id:
        return
    if meeting.status == 2:
        raise NotFoundError("room not found")
    if meeting.status == 0 and not is_host and not meeting.allow_join_before_host:
        raise ForbiddenError("meeting has not started")

    now = datetime.now(UTC)
    settings = get_settings()
    max_participants = meeting.max_participants or settings.room.max_participants
    selected = select_node(
        get_registry().snapshot(),
        settings.room.sfu_strategy,
        max_participants,
    )
    if selected is None:
        raise UnavailableError("no sfu node with enough capacity")
    node = _node(selected.name)
    attributes = _room_attributes(meeting)
    await livekit_service.create_room(
        node,
        meeting.room_num,
        metadata=livekit_service.room_metadata(attributes.model_dump()),
        empty_timeout=settings.room.empty_timeout,
        max_participants=max_participants,
    )
    meeting.sfu_id = node.name
    meeting.status = 1
    meeting.actual_start = now
    try:
        await session.commit()
    except Exception:
        await session.rollback()
        await livekit_service.delete_room(node, meeting.room_num)
        raise
    await session.refresh(meeting)


async def schedule_room(session: AsyncSession, params: ScheduleRoomParams) -> RoomInfo:
    room_num = await _pick_room_num(session)
    creator_id = params.creator_id or f"user-{secrets.token_hex(4)}"
    creator_name = params.creator_name.strip() or creator_id
    meeting = Meeting(
        room_num=room_num,
        name=params.name.strip(),
        password=params.password,
        # 预约时也固化全局人数上限，首次入会调度才能正确预估容量。
        max_participants=params.max_participants or get_settings().room.max_participants,
        attributes=params.attributes.model_dump(),
        status=0,
        creator_id=creator_id,
        creator_name=creator_name,
        sfu_id="",
        scheduled_start=_as_utc(params.scheduled_start),
        scheduled_end=_as_utc(params.scheduled_end),
        allow_join_before_host=params.allow_join_before_host,
    )
    session.add(meeting)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise ConflictError("room number conflict, please retry") from exc
    await session.refresh(meeting)
    host_token = security.issue_room_token(creator_id, room_num, host=True, purpose="host")
    return _room_info(meeting, host_token=host_token)


async def _summary_rooms(room_nums: list[str]) -> set[str]:
    """批量检查已结束会议是否已有纪要；Redis 异常时视为无纪要，不影响列表。"""
    if not room_nums:
        return set()
    try:
        pipe = get_redis().pipeline()
        for room_num in room_nums:
            pipe.exists(f"rtc-summary-{room_num}")
        results = await pipe.execute()
    except Exception:  # noqa: BLE001 - 列表查询不应因 Redis 抖动失败
        logger.warning("check summary presence failed", exc_info=True)
        return set()
    return {room_num for room_num, present in zip(room_nums, results, strict=False) if present}


async def list_rooms(session: AsyncSession, user_id: str = "", include_ended: bool = False) -> list[RoomInfo]:
    statement = select(Meeting)
    if not include_ended:
        statement = statement.where(Meeting.status != 2)
    if user_id:
        statement = statement.where(Meeting.creator_id == user_id)
    meetings = list(await session.scalars(statement.order_by(Meeting.id.desc())))
    infos = [_room_info(meeting) for meeting in meetings]
    summary_rooms = await _summary_rooms([meeting.room_num for meeting in meetings if meeting.status == 2])
    for info, meeting in zip(infos, meetings, strict=True):
        if meeting.status == 2:
            info.has_summary = meeting.room_num in summary_rooms
    return infos


async def list_room_members(session: AsyncSession, room_num: str) -> list[RoomMember]:
    """服务端在线成员列表；过滤 hidden 参与者与 STT Agent。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None or not meeting.sfu_id:
        raise NotFoundError("room not found")
    node = _node(meeting.sfu_id)
    participants = await livekit_service.list_participants(node, room_num)
    members: list[RoomMember] = []
    for participant in participants:
        permission = getattr(participant, "permission", None)
        if permission is not None and permission.hidden:
            continue
        if participant.identity.startswith("stt-"):
            continue
        attributes: dict[str, str] = dict(participant.attributes or {})
        tracks: list[Any] = list(participant.tracks or [])
        members.append(
            RoomMember(
                identity=participant.identity,
                name=participant.name or participant.identity,
                user_id=attributes.get("userId", participant.identity),
                is_host=attributes.get("isHost") == "true",
                mic_on=any(track.source == api.TrackSource.MICROPHONE and not track.muted for track in tracks),
                cam_on=any(track.source == api.TrackSource.CAMERA and not track.muted for track in tracks),
                hand_up=attributes.get("isHandsUp") == "true",
                joined_at_ms=participant.joined_at_ms or 0,
            )
        )
    return members


async def cancel_scheduled_room(session: AsyncSession, params: CancelScheduleParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None or meeting.status != 0:
        raise NotFoundError("scheduled room not found")
    _require_host(meeting, params.user_id)
    meeting.status = 2
    meeting.actual_end = datetime.now(UTC)
    await session.commit()
    return True


async def update_scheduled_room(session: AsyncSession, params: UpdateScheduleParams) -> RoomInfo:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None or meeting.status != 0:
        raise NotFoundError("scheduled room not found")
    _require_host(meeting, params.user_id)

    fields = params.model_fields_set
    next_start = params.scheduled_start if "scheduled_start" in fields else meeting.scheduled_start
    next_end = params.scheduled_end if "scheduled_end" in fields else meeting.scheduled_end
    next_start_utc = _as_utc(next_start)
    next_end_utc = _as_utc(next_end)
    if next_start_utc and next_end_utc and next_end_utc <= next_start_utc:
        raise ConflictError("scheduled_end must be later than scheduled_start")

    if params.name is not None:
        name = params.name.strip()
        if not name:
            raise ConflictError("name is required")
        meeting.name = name
    if "scheduled_start" in fields:
        meeting.scheduled_start = next_start_utc
    if "scheduled_end" in fields:
        # null 是合法输入：明确清空结束时间。
        meeting.scheduled_end = next_end_utc
    await session.commit()
    await session.refresh(meeting)
    return _room_info(meeting)


async def join_room(session: AsyncSession, params: JoinRoomParams) -> JoinInfo:
    # 行锁避免预约会议首次入会时并发创建两次 LiveKit 房间。
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None or meeting.status == 2:
        raise NotFoundError("room not found")
    if meeting.password and params.password != meeting.password:
        raise ForbiddenError("invalid room password")

    is_host = False
    if params.user_id and params.user_id == meeting.creator_id:
        # 仅凭 creator_id 不能成为主持人；必须持有创建/预约时下发的 host token。
        try:
            claims = security.decode_room_token(params.host_token, purpose="host")
        except Exception as exc:  # noqa: BLE001 - 统一转成 403，避免泄露 token 解析细节
            raise ForbiddenError("host token required") from exc
        if (
            claims.get("room") != meeting.room_num
            or claims.get("sub") != params.user_id
            or claims.get("host") is not True
        ):
            raise ForbiddenError("invalid host token")
        is_host = True

    await _ensure_started(session, meeting, is_host=is_host)
    node = _node(meeting.sfu_id)
    user_name = params.user_name.strip() or params.user_id
    attributes = {"userId": params.user_id}
    if is_host:
        attributes["isHost"] = "true"
    token = livekit_service.build_join_token(
        meeting.room_num,
        params.user_id,
        name=user_name,
        is_host=is_host,
        attributes=attributes,
    )
    session_token = security.issue_room_token(params.user_id, meeting.room_num, host=is_host)
    return JoinInfo(
        room_num=meeting.room_num,
        room_name=meeting.name,
        identity=params.user_id,
        user_id=params.user_id,
        user_name=user_name,
        sfu_ws_url=_public_ws(node),
        token=token,
        attributes=_room_attributes(meeting),
        is_host=is_host,
        max_participants=meeting.max_participants,
        actual_start=meeting.actual_start,
        session_token=session_token,
    )


async def close_room(session: AsyncSession, params: CloseRoomParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None:
        raise NotFoundError("room not found")
    if meeting.creator_id and params.user_id != meeting.creator_id:
        raise ForbiddenError("only host can close room")
    if meeting.status == 2:
        # 重复关会直接视为成功，不再对已删除的 LiveKit 房间发请求。
        return False

    if meeting.sfu_id:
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
    info = _room_info(meeting)
    if meeting.status == 2:
        info.has_summary = meeting.room_num in await _summary_rooms([meeting.room_num])
    return info


async def refresh_host_token(session: AsyncSession, room_num: str, user_id: str) -> str:
    """当前主持人凭房间会话 token 换发 host token，解决主持权转交后重入会问题。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, user_id)
    return security.issue_room_token(user_id, room_num, host=True, purpose="host")


async def finish_room_by_event(session: AsyncSession, room_num: str) -> None:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None or meeting.status == 2:
        return
    meeting.status = 2
    meeting.actual_end = datetime.now(UTC)
    await session.commit()


async def recover_running_rooms(session: AsyncSession) -> int:
    """MCS 重启对账：DB 中 status=1 但 SFU 已不存在的房间置为已结束。

    节点 API 不可达时跳过该节点，避免把暂时失联误判成房间结束。
    """
    meetings = list(await session.scalars(select(Meeting).where(Meeting.status == 1)))
    if not meetings:
        return 0

    by_node: dict[str, list[Meeting]] = {}
    for meeting in meetings:
        if meeting.sfu_id:
            by_node.setdefault(meeting.sfu_id, []).append(meeting)

    changed = 0
    now = datetime.now(UTC)
    for node_name, node_meetings in by_node.items():
        node = livekit_service.find_node(node_name)
        if node is None:
            logger.warning("recover rooms skipped: sfu node not found node=%s", node_name)
            continue
        try:
            rooms = await livekit_service.list_rooms(node)
        except Exception:  # noqa: BLE001 - 节点暂时不可达，保留 DB 状态
            logger.warning("recover rooms skipped: list rooms failed node=%s", node_name, exc_info=True)
            continue
        existing = {room.name for room in rooms}
        for meeting in node_meetings:
            if meeting.room_num in existing:
                continue
            meeting.status = 2
            meeting.actual_end = now
            changed += 1
            logger.info("recover rooms: mark ended room=%s node=%s", meeting.room_num, node_name)
    if changed:
        await session.commit()
    return changed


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
    meeting.creator_name = new_host.name or meeting.creator_name
    await session.commit()
    return new_host.identity


async def handle_participant_left(session: AsyncSession, room_num: str, identity: str) -> str | None:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None or identity != meeting.creator_id:
        return None
    return await transfer_host(session, room_num)


async def mute_participant(session: AsyncSession, params: MuteParticipantParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)
    node = _node(meeting.sfu_id)
    await livekit_service.mute_participant_mic(node, meeting.room_num, params.target_id)
    return True


async def rename_participant(session: AsyncSession, params: RenameParticipantParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    if params.user_id != params.target_id:
        _require_host(meeting, params.user_id)
    name = params.name.strip()
    if not name:
        raise ConflictError("name is required")
    node = _node(meeting.sfu_id)
    await livekit_service.update_participant_name(node, meeting.room_num, params.target_id, name)
    if params.target_id == meeting.creator_id:
        meeting.creator_name = name
        await session.commit()
    return True


def room_attributes_dict(meeting: Meeting) -> dict[str, Any]:
    return _room_attributes(meeting).model_dump()


async def update_room_attributes(session: AsyncSession, params: UpdateRoomAttributesParams) -> RoomAttributes:
    """主持人更新房间级权限，并同步到 LiveKit room metadata。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)

    values = _room_attributes(meeting).model_dump()
    for field in (
        "allow_mem_rename",
        "allow_mem_open_cam",
        "allow_mem_open_mic",
        "allow_mem_share_screen",
    ):
        value = getattr(params, field)
        if value is not None:
            values[field] = value
    meeting.attributes = values
    await session.commit()

    if meeting.sfu_id:
        node = livekit_service.find_node(meeting.sfu_id)
        if node is not None:
            try:
                await livekit_service.update_room_metadata(
                    node, meeting.room_num, livekit_service.room_metadata(values)
                )
            except Exception:  # noqa: BLE001 - 房间可能刚被回收，DB 权限已生效
                logger.warning("update room attributes metadata failed room=%s", meeting.room_num)
    return RoomAttributes.model_validate(values)


def _require_host(meeting: Meeting, user_id: str) -> None:
    if meeting.creator_id and user_id != meeting.creator_id:
        raise ForbiddenError("only host can perform this action")


async def transfer_host_to(session: AsyncSession, params: HostTransferParams) -> bool:
    """主持人主动把主持权移交给指定成员，并同步 DB 与 attributes。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num).with_for_update())
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)
    if params.target_id == meeting.creator_id:
        return True

    node = _node(meeting.sfu_id)
    target_name = ""
    try:
        participants = await livekit_service.list_participants(node, meeting.room_num)
        target = next((item for item in participants if item.identity == params.target_id), None)
        target_name = target.name if target is not None else ""
    except Exception:  # noqa: BLE001 - 名称同步失败不影响主持权移交
        target_name = ""
    try:
        await livekit_service.update_participant_attributes(
            node, meeting.room_num, params.target_id, {"isHost": "true"}
        )
        await livekit_service.update_participant_attributes(node, meeting.room_num, params.user_id, {"isHost": "false"})
    except Exception as exc:  # noqa: BLE001 - 目标可能已离会
        raise NotFoundError("target participant not found") from exc

    meeting.creator_id = params.target_id
    if target_name:
        meeting.creator_name = target_name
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
