"""用户鉴权与账号维护。"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.core.errors import UnauthorizedError
from meeting.core.security import hash_password, verify_password
from meeting.db.models import User


async def authenticate(session: AsyncSession, username: str, password: str) -> User:
    user = await session.scalar(select(User).where(User.username == username))
    if user is None or not verify_password(password, user.password_hash):
        raise UnauthorizedError("invalid credentials")
    return user


async def upsert_user(session: AsyncSession, username: str, password: str, role: str = "member") -> User:
    user = await session.scalar(select(User).where(User.username == username))
    if user is None:
        user = User(username=username, password_hash=hash_password(password), role=role)
        session.add(user)
    else:
        user.password_hash = hash_password(password)
        user.role = role
    await session.commit()
    await session.refresh(user)
    return user
