"""会议域契约（Pydantic v2 = OpenAPI 单一源）。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

# 会议内身份 ID：只允许字母数字和 _-，避免把任意文本塞进 LiveKit identity。
IDENTITY_PATTERN = r"^[A-Za-z0-9_-]*$"
ROOM_NUM_PATTERN = r"^[0-9]{4,32}$"


class RoomAttributes(BaseModel):
    """房间级属性，随房间 metadata 同步给参会者。"""

    allow_mem_rename: bool = True
    allow_mem_open_cam: bool = True
    allow_mem_open_mic: bool = True
    allow_mem_share_screen: bool = True
    subtitle: bool = False
    auto_mic_max: int = Field(default=0, ge=0, le=10000)
    auto_camera_max: int = Field(default=0, ge=0, le=10000)


class CreateRoomParams(BaseModel):
    name: str = Field(default="", max_length=128)
    password: str = Field(default="", max_length=64)
    max_participants: int = Field(default=0, ge=0, le=10000)
    creator_id: str = Field(default="", max_length=64, pattern=IDENTITY_PATTERN)
    creator_name: str = Field(default="", max_length=128)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    allow_join_before_host: bool = True
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)

    @model_validator(mode="after")
    def _check_schedule_range(self) -> CreateRoomParams:
        if self.scheduled_start and self.scheduled_end and self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be later than scheduled_start")
        return self


class JoinRoomParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    user_name: str = Field(default="", max_length=128)
    password: str = Field(default="", max_length=64)
    # 创建者/预约人本地保存的 host token；缺失时只能以普通成员加入
    host_token: str = Field(default="", max_length=4096)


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
    # 调用会控/成员/纪要接口的短期房间会话 token
    session_token: str = ""
    # 仅创建房间时返回；用于之后以主持人身份重新加入
    host_token: str = ""


class RoomInfo(BaseModel):
    room_num: str
    name: str = ""
    status: int = 0
    creator_id: str = ""
    creator_name: str = ""
    has_password: bool = False
    # 已结束会议是否已有纪要（首页据此决定是否显示「纪要」）
    has_summary: bool = False
    sfu_id: str = ""
    max_participants: int = 0
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    actual_start: datetime | None = None
    actual_end: datetime | None = None
    created_at: datetime | None = None
    # 仅 scheduleRoom 创建响应携带；列表/查询接口不返回
    host_token: str = ""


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


class HostTokenResult(BaseModel):
    """会话内换发 host token（主持权转交后新主持人可保存用于重入会）。"""

    host_token: str


class ScheduleRoomParams(BaseModel):
    name: str = Field(default="", max_length=128)
    password: str = Field(default="", max_length=64)
    creator_id: str = Field(default="", max_length=64, pattern=IDENTITY_PATTERN)
    creator_name: str = Field(default="", max_length=128)
    scheduled_start: datetime
    scheduled_end: datetime | None = None
    max_participants: int = Field(default=0, ge=0, le=10000)
    allow_join_before_host: bool = True
    attributes: RoomAttributes = Field(default_factory=RoomAttributes)

    @model_validator(mode="after")
    def _check_schedule_range(self) -> ScheduleRoomParams:
        if self.scheduled_end and self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be later than scheduled_start")
        return self


class UpdateScheduleParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    name: str | None = Field(default=None, max_length=128)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None


class CancelScheduleParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class CloseRoomParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class HostTransferParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    target_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class MuteAllParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class RemoveParticipantParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    target_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class MuteParticipantParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    target_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)


class RenameParticipantParams(BaseModel):
    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    target_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    name: str = Field(min_length=1, max_length=128)


class UpdateRoomAttributesParams(BaseModel):
    """主持人会控：仅更新房间级权限，不影响已有媒体。"""

    room_num: str = Field(min_length=4, max_length=32, pattern=ROOM_NUM_PATTERN)
    user_id: str = Field(min_length=1, max_length=64, pattern=IDENTITY_PATTERN)
    allow_mem_rename: bool | None = None
    allow_mem_open_cam: bool | None = None
    allow_mem_open_mic: bool | None = None
    allow_mem_share_screen: bool | None = None
