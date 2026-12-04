"""安全工具：JWT 签发/校验与口令哈希（argon2）。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from jwt import PyJWTError

from meeting.config import get_settings
from meeting.core.errors import UnauthorizedError

_hasher = PasswordHasher()


def hash_password(value: str) -> str:
    return _hasher.hash(value)


def verify_password(value: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, value)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def issue_token(subject: str, role: str = "member") -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": now,
        "exp": now + timedelta(seconds=settings.security.jwt_ttl_seconds),
    }
    return jwt.encode(payload, settings.security.jwt_secret, algorithm="HS256")


def decode_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.security.jwt_secret, algorithms=["HS256"])
    except PyJWTError as exc:
        raise UnauthorizedError("invalid or expired token") from exc


def issue_room_token(subject: str, room: str, *, host: bool = False, purpose: str = "session") -> str:
    """签发房间级会话/host token。

    session：入会后调用会控/成员/纪要接口的凭证，短 TTL。
    host：创建或预约时发给创建者，用于以主持人身份入会/修改预约，长 TTL。
    """
    settings = get_settings()
    now = datetime.now(UTC)
    ttl = settings.security.host_token_ttl_seconds if purpose == "host" else settings.security.session_ttl_seconds
    payload: dict[str, Any] = {
        "sub": subject,
        "room": room,
        "host": host,
        "kind": purpose,
        "iat": now,
        "exp": now + timedelta(seconds=ttl),
    }
    return jwt.encode(payload, settings.security.jwt_secret, algorithm="HS256")


def decode_room_token(token: str, *, purpose: str | None = None) -> dict[str, Any]:
    claims = decode_token(token)
    if purpose is not None and claims.get("kind") != purpose:
        raise UnauthorizedError("invalid room token type")
    if not claims.get("room") or not claims.get("sub"):
        raise UnauthorizedError("invalid room token")
    return claims
