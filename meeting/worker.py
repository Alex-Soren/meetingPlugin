"""STT worker 入口（双入口②）。

`poetry run meeting stt` 或 console script `meeting-worker`：
启动控制 API（/v1/jobs、/v1/summary）+ 纪要空闲 worker。
重依赖（livekit rtc / funasr / sherpa）需 `poetry install --extras stt`。
"""

from __future__ import annotations

import asyncio
import logging

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from meeting.config import get_settings
from meeting.stt.control import router as control_router
from meeting.stt.summary import router as summary_router
from meeting.stt.summary import start_idle_worker


def create_worker_app() -> FastAPI:
    app = FastAPI(title="meetingPlugin STT worker", version="0.1.0")
    worker_token = get_settings().stt.worker_token

    @app.middleware("http")
    async def verify_worker_token(request: Request, call_next):  # type: ignore[no-untyped-def]
        # 只保护控制/纪要接口；/health 留给探针。
        if worker_token and request.url.path.startswith("/v1/"):
            if request.headers.get("X-Worker-Token") != worker_token:
                return JSONResponse(
                    status_code=401,
                    content={"code": 401, "success": False, "msg": "invalid worker token", "data": None},
                )
        return await call_next(request)

    app.include_router(control_router)
    app.include_router(summary_router)
    return app


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    settings = get_settings()
    config = uvicorn.Config(
        create_worker_app(),
        host=settings.stt.worker_host,
        port=settings.stt.worker_port,
        log_level="info",
    )
    server = uvicorn.Server(config)

    async def serve() -> None:
        idle_task = start_idle_worker()
        try:
            await server.serve()
        finally:
            if idle_task is not None:
                idle_task.cancel()
                await asyncio.gather(idle_task, return_exceptions=True)

    asyncio.run(serve())


if __name__ == "__main__":
    main()
