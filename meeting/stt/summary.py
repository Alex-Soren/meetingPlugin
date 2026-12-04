"""会议纪要：从 Redis 转写流生成结构化纪要（Ollama /api/chat format=json）。"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import urllib.request
from typing import Any, cast

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from meeting.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter()


class SummaryRequest(BaseModel):
    model: str | None = None


def _redis() -> Any:
    import redis.asyncio as redis

    url = get_settings().redis.url
    if not url:
        raise HTTPException(status_code=503, detail="redis is not configured")
    return redis.from_url(url, decode_responses=True)


async def _read_transcript(room: str) -> tuple[str, int]:
    client = _redis()
    try:
        entries = await client.xrange(f"rtc-transcript-{room}", min="-", max="+")
    finally:
        await client.aclose()

    lines: list[str] = []
    for _, fields in entries:
        text = fields.get("text", "")
        who = fields.get("participant_identity", "未知")
        try:
            start = int(fields.get("start_ms", "0"))
        except (TypeError, ValueError):
            start = 0
        if text:
            lines.append(f"[{start // 1000}s] {who}: {text}")
    return "\n".join(lines), len(entries)


def _extract_json(raw: str) -> dict[str, Any]:
    raw = raw.strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw)
    try:
        value = json.loads(raw)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw, re.S)
        if not match:
            raise
        value = json.loads(match.group(0))
    if not isinstance(value, dict):
        raise ValueError("summary is not a JSON object")
    return value


def _trim_transcript(transcript: str) -> str:
    max_chars = get_settings().stt.summary_max_chars
    if max_chars <= 0 or len(transcript) <= max_chars:
        return transcript
    half = max_chars // 2
    logger.warning("transcript too long (%d chars), truncating to %d chars", len(transcript), max_chars)
    return transcript[:half] + "\n...[中间转写过长已省略]...\n" + transcript[-half:]


def _ollama_chat(model: str, transcript: str) -> dict[str, Any]:
    system = "你是中文会议纪要助手。只输出一个 JSON 对象，不要 markdown 代码块。"
    user = f"""根据会议转写生成结构化纪要。字段：
- title: 会议标题
- summary: 2-3 句摘要
- topics: 数组，每项 {{"topic": "议题", "points": ["要点"]}}
- decisions: 字符串数组，已明确的决定（不要把进度汇报或任务安排放进 decisions）
- action_items: 数组，每项 {{"owner": "负责人", "task": "任务", "due": "截止时间"}}；未知填 ""

转写：
{transcript}"""
    body = json.dumps(
        {
            "model": model,
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.2},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
        }
    ).encode()
    base_url = get_settings().stt.ollama_url.rstrip("/")
    request = urllib.request.Request(
        f"{base_url}/api/chat",
        data=body,
        headers={"Content-Type": "application/json"},
    )
    # 显式禁用环境代理：容器里常带 HTTP_PROXY，访问集群内 Ollama 不应绕代理。
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=600) as response:
        data = json.load(response)
    return _extract_json(data["message"]["content"])


@router.post("/v1/summary/{room}")
async def generate_summary(room: str, req: SummaryRequest | None = None) -> dict[str, Any]:
    # 同一房间同时只允许一个生成任务：关会收尾和空闲 worker 可能同时触发。
    lock_client = _redis()
    lock_key = f"rtc-summary-lock-{room}"
    try:
        acquired = await lock_client.set(lock_key, "1", nx=True, ex=600)
    finally:
        await lock_client.aclose()
    if not acquired:
        raise HTTPException(status_code=409, detail="summary generation already in progress")

    try:
        transcript, entries = await _read_transcript(room)
        if not transcript:
            raise HTTPException(status_code=404, detail=f"no transcript for room {room}")

        transcript = _trim_transcript(transcript)
        model = (req.model if req else None) or get_settings().stt.summary_model
        try:
            summary = await asyncio.to_thread(_ollama_chat, model, transcript)
        except Exception as exc:
            logger.exception("summary generation failed room=%s", room)
            raise HTTPException(status_code=502, detail=f"summary generation failed: {exc}") from exc

        result = {
            "room": room,
            "model": model,
            "generated_at_ms": int(time.time() * 1000),
            "transcript_entries": entries,
            "summary": summary,
        }
        client = _redis()
        try:
            await client.set(
                f"rtc-summary-{room}",
                json.dumps(result, ensure_ascii=False),
                ex=get_settings().stt.summary_ttl_sec,
            )
        finally:
            await client.aclose()
        return result
    finally:
        client = _redis()
        try:
            await client.delete(lock_key)
        finally:
            await client.aclose()


@router.get("/v1/summary/{room}")
async def get_summary(room: str) -> dict[str, Any]:
    client = _redis()
    try:
        raw = await client.get(f"rtc-summary-{room}")
    finally:
        await client.aclose()
    if not raw:
        raise HTTPException(status_code=404, detail=f"no summary for room {room}")
    return cast(dict[str, Any], json.loads(raw))


async def _idle_loop() -> None:
    """空闲自动纪要：转写超过阈值无新增且尚无纪要时生成。"""
    idle_sec = get_settings().stt.summary_auto_idle_sec
    if idle_sec <= 0:
        return
    while True:
        await asyncio.sleep(60)
        try:
            client = _redis()
            try:
                async for key in client.scan_iter(match="rtc-transcript-*", count=100):
                    room = key.split("rtc-transcript-", 1)[-1]
                    if await client.exists(f"rtc-summary-{room}"):
                        continue
                    last = await client.xrevrange(key, count=1)
                    if not last:
                        continue
                    fields = last[0][1]
                    created_ms = int(fields.get("created_at_ms", "0"))
                    if created_ms <= 0 or int(time.time() * 1000) - created_ms < idle_sec * 1000:
                        continue
                    await generate_summary(room, None)
            finally:
                await client.aclose()
        except Exception:
            logger.exception("summary idle worker failed")


def start_idle_worker() -> asyncio.Task[None] | None:
    if get_settings().stt.summary_auto_idle_sec <= 0:
        return None
    return asyncio.create_task(_idle_loop(), name="summary-idle-worker")
