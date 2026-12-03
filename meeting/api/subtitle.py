"""字幕控制路由。阶段 5 落地：主持人校验 + 写房间 metadata + 启停 STT worker。"""

from __future__ import annotations

from fastapi import APIRouter

from meeting.core.errors import NotImplementedYetError
from meeting.schemas.base import MeetingResponse
from meeting.schemas.subtitle import SubtitleParams

router = APIRouter(prefix="/mcs-api/room", tags=["subtitle"])


@router.post("/setSubtitle", response_model=MeetingResponse[dict[str, bool]])
async def set_subtitle(params: SubtitleParams) -> MeetingResponse[dict[str, bool]]:
    raise NotImplementedYetError("字幕控制将在阶段 5 落地")
