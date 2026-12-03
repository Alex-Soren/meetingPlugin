"""Redis 异步客户端（运行时状态：节点在线/负载、转写流、号码池）。"""

from __future__ import annotations

from redis.asyncio import Redis

from meeting.config import get_settings

_client: Redis | None = None


def get_redis() -> Redis:
    global _client
    if _client is None:
        _client = Redis.from_url(get_settings().redis.url, decode_responses=True)
    return _client


async def close_redis() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
