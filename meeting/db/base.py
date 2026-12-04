"""SQLAlchemy 2.x 声明基类与通用时间戳 mixin。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    """所有 ORM 模型的声明基类；Alembic 通过它拿到 metadata。"""


class TimestampMixin:
    """创建/更新时间；updated_at 在每次 UPDATE 时由数据库函数刷新。"""

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
