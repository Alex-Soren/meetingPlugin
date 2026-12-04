"""纪要路由：MCS 代理 worker 的生成/读取。"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.api.deps import require_host_token, require_room_session, room_actor
from meeting.db.session import get_session
from meeting.schemas.base import MeetingResponse
from meeting.schemas.summary import SummaryRequest, SummaryResult
from meeting.services import stt_control

router = APIRouter(prefix="/mcs-api/room", tags=["纪要"])


def _to_result(room_num: str, raw: dict[str, Any]) -> SummaryResult:
    generated_ms = int(raw.get("generated_at_ms", 0) or 0)
    generated_at = datetime.fromtimestamp(generated_ms / 1000, UTC) if generated_ms > 0 else None
    return SummaryResult(
        room_num=room_num,
        content=raw.get("summary") or {},
        model=str(raw.get("model", "")),
        generated_at=generated_at,
    )


@router.post("/summary", response_model=MeetingResponse[SummaryResult], summary="生成纪要")
async def generate_summary(
    room_num: str,
    req: SummaryRequest,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[SummaryResult]:
    req.user_id = room_actor(claims, room_num)
    raw = await stt_control.generate_summary(session, room_num, req.user_id, req.generate)
    return MeetingResponse(data=_to_result(room_num, raw))


@router.get("/summary", response_model=MeetingResponse[SummaryResult], summary="查询纪要")
async def get_summary(
    room_num: str,
    claims: dict[str, object] = Depends(require_room_session),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[SummaryResult]:
    user_id = room_actor(claims, room_num)
    raw = await stt_control.generate_summary(session, room_num, user_id, False)
    return MeetingResponse(data=_to_result(room_num, raw))


@router.get("/summaryByHost", response_model=MeetingResponse[SummaryResult], summary="主持人查询纪要")
async def get_summary_by_host(
    room_num: str,
    claims: dict[str, object] = Depends(require_host_token),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[SummaryResult]:
    """首页历史列表使用 host token 读取已结束会议的纪要。"""
    user_id = room_actor(claims, room_num)
    raw = await stt_control.generate_summary(session, room_num, user_id, False)
    return MeetingResponse(data=_to_result(room_num, raw))


@router.post("/summaryByHost", response_model=MeetingResponse[SummaryResult], summary="主持人生成纪要")
async def generate_summary_by_host(
    room_num: str,
    req: SummaryRequest,
    claims: dict[str, object] = Depends(require_host_token),
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[SummaryResult]:
    req.user_id = room_actor(claims, room_num)
    raw = await stt_control.generate_summary(session, room_num, req.user_id, req.generate)
    return MeetingResponse(data=_to_result(room_num, raw))


@router.get("/summaryPublic", response_model=MeetingResponse[SummaryResult], summary="公开查询已结束会议纪要")
async def get_public_summary(
    room_num: str,
    session: AsyncSession = Depends(get_session),
) -> MeetingResponse[SummaryResult]:
    """demo：已结束会议纪要对首页公开只读；仅 status=2，无生成入口。"""
    raw = await stt_control.get_public_summary(session, room_num)
    return MeetingResponse(data=_to_result(room_num, raw))
