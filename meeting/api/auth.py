"""鉴权路由（Phase 2）：用户名/口令换 JWT。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.config import get_settings
from meeting.core import security
from meeting.db.session import get_session
from meeting.schemas.auth import TokenRequest, TokenResponse
from meeting.services import auth as auth_service

router = APIRouter(prefix="/mcs-api/auth", tags=["认证"])


@router.post("/token", response_model=TokenResponse, summary="签发用户令牌")
async def issue_token(req: TokenRequest, session: AsyncSession = Depends(get_session)) -> TokenResponse:
    user = await auth_service.authenticate(session, req.username, req.password)
    token = security.issue_token(user.username, user.role)
    return TokenResponse(
        access_token=token,
        expires_in=get_settings().security.jwt_ttl_seconds,
    )
