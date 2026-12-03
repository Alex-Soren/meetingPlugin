"""纪要契约。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class SummaryRequest(BaseModel):
    user_id: str = ""
    generate: bool = False


class SummaryResult(BaseModel):
    room_num: str
    content: dict[str, Any] = Field(default_factory=dict)
    model: str = ""
    generated_at: datetime | None = None
