"""AI 纪要（阶段 5）：读 Redis 转写 → Ollama /api/chat format=json → 结构化纪要。"""

from __future__ import annotations

from typing import Any


def generate_summary(transcript: str, model: str = "") -> dict[str, Any]:
    raise NotImplementedError("纪要生成将在阶段 5 落地")
