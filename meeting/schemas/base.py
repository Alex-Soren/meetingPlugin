"""通用契约：统一响应与分页。"""

from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class MeetingResponse(BaseModel, Generic[T]):
    """统一响应：code=0 表示成功。"""

    code: int = 0
    success: bool = True
    msg: str = ""
    data: T | None = None


class PagedQuery(BaseModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=200)


class PaginatedResult(BaseModel, Generic[T]):
    total: int = 0
    items: list[T] = Field(default_factory=list)
