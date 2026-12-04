"""字幕/纪要控制：MCS 是唯一控制入口，worker 提供 /v1/jobs 与 /v1/summary。"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, cast

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.config import get_settings
from meeting.core.errors import ForbiddenError, NotFoundError, UnavailableError
from meeting.db.models import Meeting
from meeting.schemas.room import RoomAttributes
from meeting.schemas.subtitle import SubtitleParams
from meeting.services import livekit as livekit_service

logger = logging.getLogger(__name__)


def _attributes(meeting: Meeting) -> RoomAttributes:
    try:
        return RoomAttributes.model_validate(meeting.attributes or {})
    except (TypeError, ValueError):
        return RoomAttributes()


def _require_host(meeting: Meeting, user_id: str) -> None:
    if meeting.creator_id and user_id != meeting.creator_id:
        raise ForbiddenError("only host can perform this action")


async def _worker_request(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    timeout: float = 15.0,
) -> dict[str, Any]:
    base = get_settings().stt.worker_url.rstrip("/")
    headers: dict[str, str] = {}
    worker_token = get_settings().stt.worker_token
    if worker_token:
        headers["X-Worker-Token"] = worker_token
    try:
        async with httpx.AsyncClient(timeout=timeout, trust_env=False) as client:
            response = await client.request(method, f"{base}{path}", json=payload, headers=headers)
            if response.status_code == 404:
                raise NotFoundError("stt worker: not found")
            response.raise_for_status()
            data = response.json()
            if not isinstance(data, dict):
                raise UnavailableError("stt worker returned invalid payload")
            return cast(dict[str, Any], data)
    except httpx.HTTPStatusError as exc:
        raise UnavailableError(f"stt worker error: {exc.response.status_code}") from exc
    except httpx.HTTPError as exc:
        raise UnavailableError(f"stt worker unavailable: {exc}") from exc


async def set_subtitle(session: AsyncSession, params: SubtitleParams) -> bool:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == params.room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    _require_host(meeting, params.user_id)

    node = livekit_service.find_node(meeting.sfu_id)
    if node is None:
        raise UnavailableError("sfu node not found")

    identity = f"stt-{meeting.room_num}"
    attributes = _attributes(meeting).model_dump()
    attributes["subtitle"] = params.enabled

    if params.enabled:
        token = livekit_service.build_join_token(
            meeting.room_num,
            identity,
            name="字幕",
            can_publish=False,
            hidden=True,
            agent=True,
            attributes={"isHost": "false"},
        )
        # 先确保 worker 启动成功，再写房间状态，避免“字幕已开但没人转写”。
        await _worker_request(
            "POST",
            "/v1/jobs",
            {
                "room": meeting.room_num,
                "livekit_url": node.ws_url,
                "token": token,
                "identity": identity,
                "engine": get_settings().stt.engine,
            },
        )
        try:
            await livekit_service.update_room_metadata(
                node, meeting.room_num, json.dumps(attributes, ensure_ascii=False)
            )
        except Exception as exc:  # noqa: BLE001 - 房间可能刚被回收
            try:
                await _worker_request("DELETE", f"/v1/jobs/{meeting.room_num}")
            except UnavailableError:
                pass
            raise UnavailableError("room metadata update failed") from exc
        meeting.attributes = attributes
        await session.commit()
    else:
        meeting.attributes = attributes
        await session.commit()
        # 关闭优先保证房间状态；房间可能已被空置回收，metadata 更新失败只告警。
        try:
            await livekit_service.update_room_metadata(
                node, meeting.room_num, json.dumps(attributes, ensure_ascii=False)
            )
        except Exception:  # noqa: BLE001
            logger.warning("update room metadata failed (room gone?) room=%s", meeting.room_num)
        try:
            await _worker_request("DELETE", f"/v1/jobs/{meeting.room_num}")
        except UnavailableError:
            logger.warning("stop subtitle job failed room=%s", meeting.room_num)
    return params.enabled


async def generate_summary(session: AsyncSession, room_num: str, user_id: str, generate: bool) -> dict[str, Any]:
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    if not user_id:
        raise ForbiddenError("user_id is required")

    if generate:
        return await _worker_request("POST", f"/v1/summary/{room_num}", {}, timeout=300.0)
    return await _worker_request("GET", f"/v1/summary/{room_num}")


async def get_public_summary(session: AsyncSession, room_num: str) -> dict[str, Any]:
    """demo：首页公开只读已结束会议纪要；仅 status=2，避免暴露会中内容。"""
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == room_num))
    if meeting is None:
        raise NotFoundError("room not found")
    if meeting.status != 2:
        raise ForbiddenError("summary is only public for ended meetings")
    return await _worker_request("GET", f"/v1/summary/{room_num}")


_close_tasks: dict[str, asyncio.Task[None]] = {}


async def _close_cleanup(room_num: str) -> None:
    """会议结束后停字幕 job，并尽快生成纪要（无转写时 worker 返回 404，直接忽略）。"""
    try:
        await _worker_request("DELETE", f"/v1/jobs/{room_num}", timeout=5.0)
    except (NotFoundError, UnavailableError):
        logger.warning("stop subtitle job after close failed room=%s", room_num)
    try:
        await _worker_request("POST", f"/v1/summary/{room_num}", {}, timeout=300.0)
    except NotFoundError:
        logger.info("no transcript after close, skip summary room=%s", room_num)
    except UnavailableError:
        logger.warning("generate summary after close failed room=%s", room_num)


def schedule_close_cleanup(room_num: str) -> None:
    """closeRoom 成功后异步收尾；同一房间重复触发只跑一次。"""
    existing = _close_tasks.get(room_num)
    if existing is not None and not existing.done():
        return
    task = asyncio.create_task(_close_cleanup(room_num), name=f"close-cleanup-{room_num}")
    _close_tasks[room_num] = task
    task.add_done_callback(
        lambda finished: _close_tasks.pop(room_num, None) if _close_tasks.get(room_num) is finished else None
    )
