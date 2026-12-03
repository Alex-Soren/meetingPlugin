"""纪要路由。阶段 5 落地。"""

from __future__ import annotations

from fastapi import APIRouter

from meeting.core.errors import NotImplementedYetError
from meeting.schemas.base import MeetingResponse
from meeting.schemas.summary import SummaryRequest, SummaryResult

router = APIRouter(prefix="/mcs-api/room", tags=["summary"])


@router.post("/summary", response_model=MeetingResponse[SummaryResult])
async def generate_summary(room_num: str, req: SummaryRequest) -> MeetingResponse[SummaryResult]:
    raise NotImplementedYetError("纪要生成将在阶段 5 落地")


@router.get("/summary", response_model=MeetingResponse[SummaryResult])
async def get_summary(room_num: str) -> MeetingResponse[SummaryResult]:
    raise NotImplementedYetError("纪要查询将在阶段 5 落地")
