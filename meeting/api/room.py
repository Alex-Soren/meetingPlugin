"""会议生命周期路由。阶段 2 落地；当前保留契约。"""

from __future__ import annotations

from fastapi import APIRouter

from meeting.core.errors import NotImplementedYetError
from meeting.schemas.base import MeetingResponse
from meeting.schemas.room import CreateRoomParams, JoinInfo, JoinRoomParams, RoomInfo

router = APIRouter(prefix="/mcs-api/room", tags=["room"])


@router.post("/fastRoom", response_model=MeetingResponse[RoomInfo], status_code=201)
async def create_room(params: CreateRoomParams) -> MeetingResponse[RoomInfo]:
    raise NotImplementedYetError("房间创建将在阶段 2 落地")


@router.post("/joinRoom", response_model=MeetingResponse[JoinInfo])
async def join_room(params: JoinRoomParams) -> MeetingResponse[JoinInfo]:
    raise NotImplementedYetError("入会将在阶段 2 落地")


@router.post("/closeRoom", response_model=MeetingResponse[dict[str, bool]])
async def close_room(room_num: str, user_id: str) -> MeetingResponse[dict[str, bool]]:
    raise NotImplementedYetError("结束会议将在阶段 2 落地")


@router.get("/roomInfo", response_model=MeetingResponse[RoomInfo])
async def room_info(room_num: str) -> MeetingResponse[RoomInfo]:
    raise NotImplementedYetError("房间查询将在阶段 2 落地")
