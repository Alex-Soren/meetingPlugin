"""转写 sink：final 段写 Redis Stream `rtc-transcript-<room>`，供纪要消费。"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict, dataclass
from typing import Protocol

from .settings import STTSettings

logger = logging.getLogger(__name__)


@dataclass
class TranscriptEvent:
    room: str
    participant_identity: str
    track_sid: str
    segment_id: str
    text: str
    start_ms: int
    end_ms: int
    language: str
    engine: str
    created_at_ms: int

    def to_fields(self) -> dict[str, str]:
        return {key: str(value) for key, value in asdict(self).items()}


class TranscriptSink(Protocol):
    async def emit(self, event: TranscriptEvent) -> None: ...

    async def close(self) -> None: ...


class NullSink:
    async def emit(self, event: TranscriptEvent) -> None:
        return

    async def close(self) -> None:
        return


class RedisSink:
    def __init__(self, url: str, ttl_sec: int = 7 * 24 * 3600) -> None:
        import redis.asyncio as redis

        self._client = redis.from_url(
            url,
            socket_connect_timeout=3,
            socket_timeout=5,
            health_check_interval=30,
        )
        self._ttl = ttl_sec

    async def emit(self, event: TranscriptEvent) -> None:
        key = f"rtc-transcript-{event.room}"
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                async with self._client.pipeline(transaction=False) as pipe:
                    pipe.xadd(key, event.to_fields(), maxlen=10000, approximate=True)  # type: ignore[arg-type]
                    pipe.expire(key, self._ttl)
                    await pipe.execute()
                return
            except Exception as exc:  # noqa: BLE001 - 网络抖动时重试，最终失败再抛给上层
                last_error = exc
                if attempt < 2:
                    await asyncio.sleep(0.2 * (2**attempt))
        if last_error is not None:
            raise last_error

    async def close(self) -> None:
        await self._client.aclose()


def build_sink(settings: STTSettings) -> TranscriptSink:
    if settings.sink == "none":
        return NullSink()
    if settings.sink == "redis":
        if not settings.redis_url:
            logger.warning("sink=redis but redis url is empty, using NullSink")
            return NullSink()
        return RedisSink(settings.redis_url, settings.transcript_ttl_sec)
    logger.warning("unknown sink=%s, using NullSink", settings.sink)
    return NullSink()
