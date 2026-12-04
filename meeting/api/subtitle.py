"""字幕控制路由：主持人开关房间字幕（写 room metadata + 启停 STT worker）。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.api.deps import require_room_session, room_actor
from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
from meeting.schemas.subtitle import SubtitleParams
from meeting.services import stt_control

router = APIRouter(prefix="/mcs-api/room", tags=["字幕"])


@router.post("/setSubtitle", response_model=MeetingResponse[dict[str, bool]], summary="设置字幕开关")
async def set_subtitle(
    params: SubtitleParams,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[dict[str, bool]]:
    params.user_id = room_actor(claims, params.room_num)
    enabled = await stt_control.set_subtitle(session, params)
    return MeetingResponse(data={"enabled": enabled})
