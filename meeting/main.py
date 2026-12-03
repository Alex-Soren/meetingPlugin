"""MCS FastAPI 入口。启动：poetry run uvicorn meeting.main:app"""

from __future__ import annotations

import logging

from fastapi import FastAPI

from meeting import __version__
from meeting.api import auth, health, room, sfu, subtitle, summary
from meeting.config import get_settings
from meeting.core.errors import register_exception_handlers


def create_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    app = FastAPI(
        title="meetingPlugin MCS",
        version=__version__,
        description="纯会议系统控制面：房间/成员/主持人/字幕/纪要/SFU 池调度",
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
