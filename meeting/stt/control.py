"""STT worker 控制 API：MCS 按房间启停字幕 job。

MCS 传入 SFU 签发的 agent token；worker 不持有全局密钥。
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import replace

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from meeting.config import get_settings

from .agent import SubtitleAgent
from .auth import build_agent_token
from .settings import STTSettings

logger = logging.getLogger(__name__)
router = APIRouter()


class JobRequest(BaseModel):
    room: str
    livekit_url: str | None = None
    token: str | None = None
    identity: str | None = None
    engine: str | None = None


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, asyncio.Task[None]] = {}

    def _settings(self, req: JobRequest) -> STTSettings:
        identity = req.identity or get_settings().stt.agent_identity
        return STTSettings.from_app(
            req.room,
            identity,
            livekit_url=req.livekit_url,
            token=req.token,
            engine=req.engine,
        )

    async def start(self, req: JobRequest) -> str:
        existing = self._jobs.get(req.room)
        if existing is not None and not existing.done():
            return "already_running"
        if not req.room:
            raise ValueError("room is required")

        settings = self._settings(req)
        if not settings.livekit_url:
            raise ValueError("livekit_url is required")
        token = settings.token or build_agent_token(settings)

        agent = SubtitleAgent(replace(settings, token=token), token)
        task = asyncio.create_task(agent.run(), name=f"stt-{req.room}")
        self._jobs[req.room] = task
        task.add_done_callback(
            lambda _task: self._jobs.pop(req.room, None) if self._jobs.get(req.room) is _task else None
        )

        # 早期失败（连不上 SFU/模型不可用）不要留下僵尸 job。
        await asyncio.sleep(0.2)
        if task.done():
            self._jobs.pop(req.room, None)
            if task.cancelled():
                raise RuntimeError(f"stt job for room {req.room} was cancelled")
            error = task.exception()
            if error is not None:
                raise error
            raise RuntimeError(f"stt job for room {req.room} stopped")
        return "started"

    async def stop(self, room: str) -> bool:
        task = self._jobs.pop(room, None)
        if task is None:
            return False
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        return True

    def list(self) -> list[str]:
        return [room for room, task in self._jobs.items() if not task.done()]


manager = JobManager()


@router.post("/v1/jobs")
async def start_job(req: JobRequest) -> dict[str, str]:
    try:
        status = await manager.start(req)
    except Exception as exc:
        logger.exception("start stt job failed room=%s", req.room)
        raise HTTPException(status_code=502, detail=f"start job failed: {exc}") from exc
    return {"status": status, "room": req.room}


@router.delete("/v1/jobs/{room}")
async def stop_job(room: str) -> dict[str, object]:
    return {"stopped": await manager.stop(room), "room": room}


@router.get("/v1/jobs")
async def list_jobs() -> dict[str, list[str]]:
    return {"rooms": manager.list()}


@router.get("/health")
async def health() -> dict[str, object]:
    return {"status": "ok", "jobs": len(manager.list())}
