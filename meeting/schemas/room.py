"""会议域契约（Pydantic v2 = OpenAPI 单一源）。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class RoomAttributes(BaseModel):
    """房间级属性，随房间 metadata 同步给参会者。"""

    allow_mem_rename: bool = True
    allow_mem_open_cam: bool = True
    allow_mem_open_mic: bool = True
    allow_mem_share_screen: bool = True
    subtitle: bool = False
    auto_mic_max: int = 0
    auto_camera_max: int = 0


class CreateRoomParams(BaseModel):
    name: str = ""
    password: str = ""
    max_participants: int = 0
    creator_id: str = ""
    creator_name: str = ""
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    allow_join_before_host: bool = True
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)


class JoinRoomParams(BaseModel):
    room_num: str
    user_id: str
    user_name: str = ""
    password: str = ""


class JoinInfo(BaseModel):
    """入会结果：SFU 地址 + 该用户专属 token。"""

    room_num: str
    room_name: str = ""
    identity: str
    user_id: str
    user_name: str = ""
    sfu_ws_url: str
    token: str
    attributes: RoomAttributes
    is_host: bool = False
    max_participants: int = 0
    actual_start: datetime | None = None


class RoomInfo(BaseModel):
    room_num: str
    name: str = ""
    status: int = 0
    creator_id: str = ""
    creator_name: str = ""
    has_password: bool = False
    sfu_id: str = ""
    max_participants: int = 0
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    actual_start: datetime | None = None
    actual_end: datetime | None = None
    created_at: datetime | None = None


class RoomMember(BaseModel):
    """在线成员（服务端视角：过滤 hidden / Agent）。"""

    identity: str
    name: str = ""
    user_id: str = ""
    is_host: bool = False
    mic_on: bool = False
    cam_on: bool = False
    hand_up: bool = False
    joined_at_ms: int = 0


class ScheduleRoomParams(BaseModel):
    name: str = ""
    password: str = ""
    creator_id: str = ""
    creator_name: str = ""
    scheduled_start: datetime
    scheduled_end: datetime | None = None
    max_participants: int = 0
    allow_join_before_host: bool = True
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)


class UpdateScheduleParams(BaseModel):
    room_num: str
    user_id: str
    name: str | None = None
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None


class CancelScheduleParams(BaseModel):
    room_num: str
    user_id: str


class CloseRoomParams(BaseModel):
    room_num: str
    user_id: str


class HostTransferParams(BaseModel):
    room_num: str
    user_id: str
    target_id: str


class MuteAllParams(BaseModel):
    room_num: str
    user_id: str


class RemoveParticipantParams(BaseModel):
    room_num: str
    user_id: str
    target_id: str


class MuteParticipantParams(BaseModel):
    room_num: str
    user_id: str
    target_id: str


class RenameParticipantParams(BaseModel):
    room_num: str
    user_id: str
    target_id: str
    name: str


class UpdateRoomAttributesParams(BaseModel):
    """主持人会控：仅更新房间级权限，不影响已有媒体。"""

    room_num: str
    user_id: str
    allow_mem_rename: bool | None = None
    allow_mem_open_cam: bool | None = None
    allow_mem_open_mic: bool | None = None
    allow_mem_share_screen: bool | None = None
