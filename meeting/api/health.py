"""系统健康与版本。"""

from __future__ import annotations

from fastapi import APIRouter

from meeting import __version__

router = APIRouter(tags=["系统"])


@router.get("/health", summary="健康检查")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "mcs", "version": __version__}


@router.get("/ready", summary="就绪检查")
async def ready() -> dict[str, str]:
    # 阶段 2 起追加 DB/Redis 探活；当前仅表示进程可用。
    return {"status": "ready"}
