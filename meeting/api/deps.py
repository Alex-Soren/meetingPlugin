"""FastAPI 依赖：JWT 能力校验（阶段 2 接入角色权限）。"""

from __future__ import annotations

from fastapi import Header

from meeting.core.errors import UnauthorizedError
from meeting.core.security import decode_token


async def require_caps(*caps: str, authorization: str | None = Header(default=None)) -> dict[str, object]:
    """占位能力校验：解析 Bearer JWT 并粗校验角色；阶段 2 接完整权限模型。"""
    if not authorization or not authorization.startswith("Bearer "):
        raise UnauthorizedError("missing bearer token")
    claims = decode_token(authorization.removeprefix("Bearer ").strip())
    role = str(claims.get("role", ""))
    if caps and role not in caps and role != "admin":
        raise UnauthorizedError("insufficient capability")
    return claims
