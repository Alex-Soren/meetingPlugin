"""MCS FastAPI 入口。启动：poetry run uvicorn meeting.main:app"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from meeting import __version__
from meeting.api import auth, health, room, sfu, subtitle, summary
from meeting.config import get_settings
from meeting.core.errors import register_exception_handlers
from meeting.db.session import get_session_factory
from meeting.services import room as room_service
from meeting.services.registry import start_refresh_loop


async def _recover_running_rooms() -> None:
    try:
        async with get_session_factory()() as session:
            await room_service.recover_running_rooms(session)
    except Exception:  # noqa: BLE001 - 恢复失败不阻塞 MCS 启动
        logging.getLogger(__name__).exception("recover running rooms failed")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    task = await start_refresh_loop()
    recovery = asyncio.create_task(_recover_running_rooms(), name="recover-running-rooms")
    try:
        yield
    finally:
        task.cancel()
        recovery.cancel()
        await asyncio.gather(task, recovery, return_exceptions=True)


def create_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    app = FastAPI(
        title="meetingPlugin MCS",
        version=__version__,
        description="纯会议系统控制面：房间/成员/主持人/字幕/纪要/SFU 池调度",
        lifespan=lifespan,
    )
    app.state.settings = settings
    register_exception_handlers(app)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(room.router)
    app.include_router(sfu.router)
    app.include_router(subtitle.router)
    app.include_router(summary.router)
    return app


app = create_app()
