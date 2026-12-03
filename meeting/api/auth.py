"""鉴权路由。阶段 2 落地用户校验；当前保留契约并明确返回未实现。"""

from __future__ import annotations

from fastapi import APIRouter

from meeting.core.errors import NotImplementedYetError
from meeting.schemas.auth import TokenRequest, TokenResponse

router = APIRouter(prefix="/mcs-api/auth", tags=["auth"])


@router.post("/token", response_model=TokenResponse)
async def issue_token(req: TokenRequest) -> TokenResponse:
    raise NotImplementedYetError("鉴权将在阶段 2 落地")
