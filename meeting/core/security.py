"""安全工具：JWT 签发/校验与口令哈希（argon2）。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from meeting.config import get_settings

_hasher = PasswordHasher()


def hash_password(value: str) -> str:
    return _hasher.hash(value)


def verify_password(value: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, value)
    except VerifyMismatchError:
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
    return jwt.decode(token, settings.security.jwt_secret, algorithms=["HS256"])
