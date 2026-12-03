"""字幕 Agent（阶段 5 实现）。

以隐藏参与者（agent=true, hidden=true, can_publish=false, can_subscribe=true）
加入房间：订阅各成员音频 → 16k 单声道 100ms 帧 → 600ms ASR chunk → VAD 断句
→ interim/final → 发布 LiveKit transcription；final 同时写 Redis sink。

一房一 SFU 后每个房间只需一个 Agent，无需跨 SFU targets/sink 去重。
"""

from __future__ import annotations


class SubtitleAgent:
    def __init__(self, room: str, livekit_url: str, token: str, engine: str = "funasr") -> None:
        self.room = room
        self.livekit_url = livekit_url
        self.token = token
        self.engine = engine

    async def run(self) -> None:
        raise NotImplementedError("字幕 Agent 将在阶段 5 落地")
