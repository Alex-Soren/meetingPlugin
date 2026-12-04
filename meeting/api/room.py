"""会议生命周期路由（Phase 2 实现）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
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
    params: CloseRoomParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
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
    room_num: str, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[list[RoomMember]]:
    members = await room_service.list_room_members(session, room_num)
    return MeetingResponse(data=members)


@router.post("/transferHost", response_model=MeetingResponse[dict[str, bool]], summary="移交主持人")
async def transfer_host(
    params: HostTransferParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    transferred = await room_service.transfer_host_to(session, params)
    return MeetingResponse(data={"transferred": transferred})


@router.post("/muteAll", response_model=MeetingResponse[dict[str, bool]], summary="全体静音")
async def mute_all(
    params: MuteAllParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    muted = await room_service.mute_all(session, params)
    return MeetingResponse(data={"muted": muted})


@router.post("/removeParticipant", response_model=MeetingResponse[dict[str, bool]], summary="移除成员")
async def remove_participant(
    params: RemoveParticipantParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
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
    params: CancelScheduleParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    cancelled = await room_service.cancel_scheduled_room(session, params)
    return MeetingResponse(data={"cancelled": cancelled})


@router.post("/updateScheduledRoom", response_model=MeetingResponse[RoomInfo], summary="修改预约")
async def update_scheduled_room(
    params: UpdateScheduleParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[RoomInfo]:
    info = await room_service.update_scheduled_room(session, params)
    return MeetingResponse(data=info)


@router.post("/muteParticipant", response_model=MeetingResponse[dict[str, bool]], summary="静音成员")
async def mute_participant(
    params: MuteParticipantParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    muted = await room_service.mute_participant(session, params)
    return MeetingResponse(data={"muted": muted})


@router.post("/renameParticipant", response_model=MeetingResponse[dict[str, bool]], summary="修改成员名称")
async def rename_participant(
    params: RenameParticipantParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    renamed = await room_service.rename_participant(session, params)
    return MeetingResponse(data={"renamed": renamed})


@router.post("/updateRoomAttributes", response_model=MeetingResponse[RoomAttributes], summary="更新会控权限")
async def update_room_attributes(
    params: UpdateRoomAttributesParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[RoomAttributes]:
    attributes = await room_service.update_room_attributes(session, params)
    return MeetingResponse(data=attributes)
