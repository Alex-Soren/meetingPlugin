"""字幕控制契约。

一房一 SFU 后，单个房间只需一个 STT worker 连接；`targets` 保留用于未来扩展，
当前实现只使用顶层 room/livekit_url/token。
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class SubtitleParams(BaseModel):
    room_num: str
    user_id: str
    enabled: bool


class JobTarget(BaseModel):
    room: str
    livekit_url: str
    token: str | None = None
    identity: str = "stt-agent"
    sink: bool = True


class SubtitleJobRequest(BaseModel):
    room: str
    livekit_url: str | None = None
    token: str | None = None
    identity: str = "stt-agent"
    engine: str | None = None
    targets: list[JobTarget] = Field(default_factory=list)


class SubtitleJobResult(BaseModel):
    room: str
    running: bool
