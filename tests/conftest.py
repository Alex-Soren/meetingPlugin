from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# 测试用：不读本机 config.yaml；给 livekit 测试一组固定密钥。
os.environ["MEETING_CONFIG"] = str(Path(__file__).parent / "nonexistent.yaml")
os.environ.setdefault("MEETING_LIVEKIT_API_KEY", "devkey")
os.environ.setdefault("MEETING_LIVEKIT_API_SECRET", "dev-only-livekit-secret-0123456789")

from meeting.main import create_app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    return TestClient(create_app())
