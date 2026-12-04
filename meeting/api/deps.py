"""FastAPI 鉴权依赖：管理员 JWT、房间会话 token、host token。"""

from __future__ import annotations

from typing import Any

from fastapi import Header

from meeting.core.errors import ForbiddenError, UnauthorizedError
from meeting.core.security import decode_room_token, decode_token


def _bearer(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise UnauthorizedError("missing bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise UnauthorizedError("missing bearer token")
    return token


async def require_admin(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """管理员 JWT：用于 SFU 管理面等控制台操作。"""
    claims = decode_token(_bearer(authorization))
    if claims.get("role") != "admin":
        raise ForbiddenError("admin capability required")
    return claims


async def require_room_session(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """房间会话 token：入会后访问会控/成员/纪要接口。"""
    return decode_room_token(_bearer(authorization), purpose="session")


async def require_host_token(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    """host token：创建/预约时下发，用于主持人重新入会或修改预约。"""
    claims = decode_room_token(_bearer(authorization), purpose="host")
    if claims.get("host") is not True:
        raise ForbiddenError("host token required")
    return claims


def room_actor(claims: dict[str, Any], room_num: str) -> str:
    """校验 token 绑定的房间，并返回服务端认可的用户 ID。"""
    if str(claims.get("room") or "") != room_num:
        raise ForbiddenError("room token mismatch")
    subject = str(claims.get("sub") or "")
    if not subject:
        raise UnauthorizedError("room token has no subject")
    return subject
