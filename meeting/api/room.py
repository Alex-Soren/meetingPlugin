"""会议生命周期路由（Phase 2 实现）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
from meeting.schemas.room import (
    CloseRoomParams,
    CreateRoomParams,
    HostTransferParams,
    JoinInfo,
    JoinRoomParams,
    MuteAllParams,
    RemoveParticipantParams,
    RoomInfo,
)
from meeting.services import room as room_service

router = APIRouter(prefix="/mcs-api/room", tags=["room"])


@router.post("/fastRoom", response_model=MeetingResponse[JoinInfo], status_code=201)
async def create_room(
    params: CreateRoomParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[JoinInfo]:
    info = await room_service.create_room(session, params)
    return MeetingResponse(data=info)


@router.post("/joinRoom", response_model=MeetingResponse[JoinInfo])
async def join_room(params: JoinRoomParams, session: AsyncSession = Depends(get_session)) -> MeetingResponse[JoinInfo]:
    info = await room_service.join_room(session, params)
    return MeetingResponse(data=info)


@router.post("/closeRoom", response_model=MeetingResponse[dict[str, bool]])
async def close_room(
    params: CloseRoomParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    closed = await room_service.close_room(session, params)
    return MeetingResponse(data={"closed": closed})


@router.get("/roomInfo", response_model=MeetingResponse[RoomInfo])
async def room_info(room_num: str, session: AsyncSession = Depends(get_session)) -> MeetingResponse[RoomInfo]:
    info = await room_service.get_room(session, room_num)
    return MeetingResponse(data=info)


@router.post("/transferHost", response_model=MeetingResponse[dict[str, bool]])
async def transfer_host(
    params: HostTransferParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    transferred = await room_service.transfer_host_to(session, params)
    return MeetingResponse(data={"transferred": transferred})


@router.post("/muteAll", response_model=MeetingResponse[dict[str, bool]])
async def mute_all(
    params: MuteAllParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    muted = await room_service.mute_all(session, params)
    return MeetingResponse(data={"muted": muted})


@router.post("/removeParticipant", response_model=MeetingResponse[dict[str, bool]])
async def remove_participant(
    params: RemoveParticipantParams, session: AsyncSession = Depends(get_session)
) -> MeetingResponse[dict[str, bool]]:
    removed = await room_service.remove_participant(session, params)
    return MeetingResponse(data={"removed": removed})
