"""会议生命周期路由（Phase 2 实现）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.api.deps import require_host_token, require_room_session, room_actor
from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
from meeting.schemas.room import (
    CancelScheduleParams,
    CloseRoomParams,
    CreateRoomParams,
    HostTokenResult,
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
from meeting.services import room as room_service
from meeting.services import stt_control

router = APIRouter(prefix="/mcs-api/room", tags=["房间"])


@router.post("/fastRoom", response_model=MeetingResponse[JoinInfo], status_code=201, summary="创建快速会议")
async def create_room(
    params: CreateRoomParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[JoinInfo]:
    info = await room_service.create_room(session, params)
    return MeetingResponse(data=info)


@router.post("/joinRoom", response_model=MeetingResponse[JoinInfo], summary="加入会议")
async def join_room(params: JoinRoomParams, session: AsyncSession = Depends(get_session)) -> MeetingResponse[JoinInfo]:
    info = await room_service.join_room(session, params)
    return MeetingResponse(data=info)


@router.post("/closeRoom", response_model=MeetingResponse[dict[str, bool]], summary="结束会议")
async def close_room(
    params: CloseRoomParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    closed = await room_service.close_room(session, params)
    if closed:
        # 旧 MCS closeRoom 的收尾：停字幕 job + 立即生成纪要；放后台避免阻塞关会。
        stt_control.schedule_close_cleanup(params.room_num)
    return MeetingResponse(data={"closed": closed})


@router.get("/roomInfo", response_model=MeetingResponse[RoomInfo], summary="查询房间信息")
async def room_info(room_num: str, session: AsyncSession = Depends(get_session)) -> MeetingResponse[RoomInfo]:
    info = await room_service.get_room(session, room_num)
    return MeetingResponse(data=info)


@router.get("/members", response_model=MeetingResponse[list[RoomMember]], summary="查询在线成员")
async def room_members(
    room_num: str,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[list[RoomMember]]:
    room_actor(claims, room_num)
    members = await room_service.list_room_members(session, room_num)
    return MeetingResponse(data=members)


@router.post("/refreshHostToken", response_model=MeetingResponse[HostTokenResult], summary="换发主持人凭证")
async def refresh_host_token(
    room_num: str,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[HostTokenResult]:
    """主持权转交后，新主持人可用当前会话 token 换发长期 host token。"""
    user_id = room_actor(claims, room_num)
    token = await room_service.refresh_host_token(session, room_num, user_id)
    return MeetingResponse(data=HostTokenResult(host_token=token))


@router.post("/transferHost", response_model=MeetingResponse[dict[str, bool]], summary="移交主持人")
async def transfer_host(
    params: HostTransferParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    transferred = await room_service.transfer_host_to(session, params)
    return MeetingResponse(data={"transferred": transferred})


@router.post("/muteAll", response_model=MeetingResponse[dict[str, bool]], summary="全体静音")
async def mute_all(
    params: MuteAllParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    muted = await room_service.mute_all(session, params)
    return MeetingResponse(data={"muted": muted})


@router.post("/removeParticipant", response_model=MeetingResponse[dict[str, bool]], summary="移除成员")
async def remove_participant(
    params: RemoveParticipantParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    removed = await room_service.remove_participant(session, params)
    return MeetingResponse(data={"removed": removed})


@router.post("/scheduleRoom", response_model=MeetingResponse[RoomInfo], status_code=201, summary="预约会议")
async def schedule_room(
    params: ScheduleRoomParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[RoomInfo]:
    info = await room_service.schedule_room(session, params)
    return MeetingResponse(data=info)


@router.get("/rooms", response_model=MeetingResponse[list[RoomInfo]], summary="查询会议列表")
async def list_rooms(
    user_id: str = "", include_ended: bool = False, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[list[RoomInfo]]:
    rooms = await room_service.list_rooms(session, user_id, include_ended)
    return MeetingResponse(data=rooms)


@router.post("/cancelScheduledRoom", response_model=MeetingResponse[dict[str, bool]], summary="取消预约")
async def cancel_scheduled_room(
    params: CancelScheduleParams,
    claims: dict[str, object] = Depends(require_host_token),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    cancelled = await room_service.cancel_scheduled_room(session, params)
    return MeetingResponse(data={"cancelled": cancelled})


@router.post("/updateScheduledRoom", response_model=MeetingResponse[RoomInfo], summary="修改预约")
async def update_scheduled_room(
    params: UpdateScheduleParams,
    claims: dict[str, object] = Depends(require_host_token),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[RoomInfo]:
    params.user_id = room_actor(claims, params.room_num)
    info = await room_service.update_scheduled_room(session, params)
    return MeetingResponse(data=info)


@router.post("/muteParticipant", response_model=MeetingResponse[dict[str, bool]], summary="静音成员")
async def mute_participant(
    params: MuteParticipantParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    muted = await room_service.mute_participant(session, params)
    return MeetingResponse(data={"muted": muted})


@router.post("/renameParticipant", response_model=MeetingResponse[dict[str, bool]], summary="修改成员名称")
async def rename_participant(
    params: RenameParticipantParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    renamed = await room_service.rename_participant(session, params)
    return MeetingResponse(data={"renamed": renamed})


@router.post("/updateRoomAttributes", response_model=MeetingResponse[RoomAttributes], summary="更新会控权限")
async def update_room_attributes(
    params: UpdateRoomAttributesParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[RoomAttributes]:
    params.user_id = room_actor(claims, params.room_num)
    attributes = await room_service.update_room_attributes(session, params)
    return MeetingResponse(data=attributes)
