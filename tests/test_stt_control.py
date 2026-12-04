from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.core.errors import ForbiddenError
from meeting.db.models import Meeting
from meeting.schemas.subtitle import SubtitleParams
from meeting.services import livekit as livekit_service
from meeting.services import stt_control


async def _meeting(session: AsyncSession) -> Meeting:
    meeting = Meeting(
        room_num="123456",
        name="demo",
        attributes={},
        status=1,
        creator_id="alice",
        sfu_id="sfu-test",
        allow_join_before_host=True,
    )
    session.add(meeting)
    await session.commit()
    await session.refresh(meeting)
    return meeting


@pytest.fixture()
def fake_worker(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str, dict[str, Any] | None]]:
    calls: list[tuple[str, str, dict[str, Any] | None]] = []

    async def request(
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        timeout: float = 15.0,
    ) -> dict[str, Any]:
        calls.append((method, path, payload))
        return {"summary": {"title": "demo"}, "model": "qwen", "generated_at_ms": 123}

    monkeypatch.setattr(stt_control, "_worker_request", request)
    return calls


@pytest.fixture()
def fake_livekit(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    metadata: list[str] = []
    monkeypatch.setattr(
        livekit_service,
        "find_node",
        lambda sfu_id: SimpleNamespace(name=sfu_id, ws_url="ws://localhost:7880"),
    )
    monkeypatch.setattr(
        livekit_service,
        "build_join_token",
        lambda room, identity, **kwargs: f"token-{identity}",
    )

    async def update_room_metadata(node: object, room: str, value: str) -> None:
        metadata.append(value)

    monkeypatch.setattr(livekit_service, "update_room_metadata", update_room_metadata)
    return metadata


async def test_set_subtitle_host_only(
    session: AsyncSession,
    fake_worker: list[tuple[str, str, dict[str, Any] | None]],
    fake_livekit: list[str],
) -> None:
    await _meeting(session)

    with pytest.raises(ForbiddenError):
        await stt_control.set_subtitle(session, SubtitleParams(room_num="123456", user_id="bob", enabled=True))

    enabled = await stt_control.set_subtitle(session, SubtitleParams(room_num="123456", user_id="alice", enabled=True))
    assert enabled is True
    meeting = await session.scalar(select(Meeting).where(Meeting.room_num == "123456"))
    assert meeting is not None
    assert meeting.attributes["subtitle"] is True
    assert fake_livekit and '"subtitle": true' in fake_livekit[-1]
    assert fake_worker[-1][0] == "POST"
    assert fake_worker[-1][1] == "/v1/jobs"
    assert fake_worker[-1][2] is not None
    assert fake_worker[-1][2]["identity"] == "stt-123456"

    disabled = await stt_control.set_subtitle(
        session, SubtitleParams(room_num="123456", user_id="alice", enabled=False)
    )
    assert disabled is False
    assert fake_worker[-1][0] == "DELETE"
    assert fake_worker[-1][1] == "/v1/jobs/123456"


async def test_summary_proxy(session: AsyncSession, fake_worker: list[tuple[str, str, dict[str, Any] | None]]) -> None:
    await _meeting(session)

    with pytest.raises(ForbiddenError):
        await stt_control.generate_summary(session, "123456", "", True)

    generated = await stt_control.generate_summary(session, "123456", "alice", True)
    assert generated["summary"]["title"] == "demo"
    assert fake_worker[-1][0] == "POST"

    read = await stt_control.generate_summary(session, "123456", "bob", False)
    assert read["model"] == "qwen"
    assert fake_worker[-1][0] == "GET"


async def test_close_cleanup_stops_job_and_generates_summary(
    fake_worker: list[tuple[str, str, dict[str, Any] | None]],
) -> None:
    await stt_control._close_cleanup("123456")
    assert fake_worker[0][0] == "DELETE"
    assert fake_worker[0][1] == "/v1/jobs/123456"
    assert fake_worker[1][0] == "POST"
    assert fake_worker[1][1] == "/v1/summary/123456"
