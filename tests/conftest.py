from __future__ import annotations

import os
import tempfile
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

# 测试配置：带一个 SFU 节点；密钥由环境变量覆盖；不读本机 config.yaml。
_CFG = Path(tempfile.gettempdir()) / "meetingplugin_test_config.yaml"
_CFG.write_text(
    "livekit:\n"
    "  nodes:\n"
    "    - name: sfu-test\n"
    "      api_url: http://localhost:7880\n"
    "      ws_url: ws://localhost:7880\n"
    "      metrics_url: http://localhost:7880/metrics\n"
    "room:\n"
    "  num_digits: 6\n"
    "  auto_transfer_host: true\n",
    encoding="utf-8",
)
os.environ["MEETING_CONFIG"] = str(_CFG)
os.environ.setdefault("MEETING_LIVEKIT_API_KEY", "devkey")
os.environ.setdefault("MEETING_LIVEKIT_API_SECRET", "test-secret-0123456789abcdef0123456789")

import meeting.db.models  # noqa: E402,F401
from meeting.db.base import Base  # noqa: E402
from meeting.main import create_app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())


@pytest.fixture()
async def session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with factory() as sess:
        yield sess
    await engine.dispose()
