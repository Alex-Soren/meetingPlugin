"""用户表：JWT 鉴权（角色：admin / host / member）。"""

from __future__ import annotations

from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from meeting.db.base import Base, TimestampMixin


class User(Base, TimestampMixin):
    """控制台账号；会议内临时参与者不落此表。"""

    __tablename__ = "user"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # 登录名，全局唯一。
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    # Argon2 密码哈希；禁止明文。
    password_hash: Mapped[str] = mapped_column(String(256), default="")
    # admin / host / member；接口层据此做权限判断。
    role: Mapped[str] = mapped_column(String(32), default="member")
