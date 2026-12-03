"""转写落库（阶段 5）：final 句子写 Redis Stream `rtc-transcript-<room>`（TTL 7 天）。"""

from __future__ import annotations


class TranscriptSink:
    async def append(self, room: str, text: str, identity: str, final: bool) -> None:
        raise NotImplementedError("转写落库将在阶段 5 落地")
