"""统一业务异常。API 层只抛这些异常，由全局处理器转成统一响应。"""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class MeetingError(Exception):
    """业务异常基类；code 同时用于 HTTP 状态码与响应 code。"""

    status_code: int = 500

    def __init__(self, message: str = "") -> None:
        super().__init__(message)
        self.message = message


class UnauthorizedError(MeetingError):
    status_code = 401


class ForbiddenError(MeetingError):
    status_code = 403


class NotFoundError(MeetingError):
    status_code = 404


class ConflictError(MeetingError):
    status_code = 409


class UnavailableError(MeetingError):
    status_code = 503


class NotImplementedYetError(MeetingError):
    """契约已定义、实现未到位的占位端点（501）。"""

    status_code = 501


def register_exception_handlers(app: FastAPI) -> None:
    """把 MeetingError 统一转换为 {code,success,msg,data} 响应。"""

    @app.exception_handler(MeetingError)
    async def _handle(request: Request, exc: MeetingError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"code": exc.status_code, "success": False, "msg": exc.message, "data": None},
        )
