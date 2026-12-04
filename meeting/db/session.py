"""异步引擎与会话工厂（延迟创建，避免导入期连库）。"""

from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine

from meeting.config import get_settings

# 进程级单例：第一个请求/命令执行时才真正创建连接池。
_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    """按 config.yaml 的异步 URL 创建引擎；pool_pre_ping 自动剔除失效连接。"""
    global _engine
    if _engine is None:
        database = get_settings().database
        _engine = create_async_engine(
            database.url,
            pool_size=database.pool_size,
            max_overflow=database.max_overflow,
            pool_pre_ping=True,
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """创建会话工厂；expire_on_commit=False 便于提交后继续读取对象属性。"""
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(get_engine(), expire_on_commit=False)
    return _session_factory


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI 依赖：每个请求一个会话，退出时自动关闭。"""
    factory = get_session_factory()
    async with factory() as session:
        yield session
