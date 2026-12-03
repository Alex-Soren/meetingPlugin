from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.core.errors import ForbiddenError
from meeting.db.models import Meeting
from meeting.schemas.room import (
    CancelScheduleParams,
    CloseRoomParams,
    CreateRoomParams,
    HostTransferParams,
    JoinRoomParams,
    MuteAllParams,
    MuteParticipantParams,
    RemoveParticipantParams,
    RenameParticipantParams,
    ScheduleRoomParams,
)
from meeting.services import livekit as livekit_service
from meeting.services import room as room_service


def _participant(identity: str, hidden: bool = False) -> Any:
    return SimpleNamespace(
        identity=identity,
        permission=SimpleNamespace(hidden=hidden),
        joined_at_ms=0,
        joined_at=0,
    )


@pytest.fixture(autouse=True)
def fake_livekit(monkeypatch: pytest.MonkeyPatch) -> dict[str, list[Any]]:
    calls: dict[str, list[Any]] = {
        "created": [],
        "deleted": [],
        "updated": [],
        "muted": [],
        "removed": [],
        "renamed": [],
        "participants": [],
    }

    async def create_room(node: object, name: str, **kwargs: object) -> None:
        calls["created"].append(name)

    async def delete_room(node: object, name: str) -> None:
        calls["deleted"].append(name)

    async def list_participants(node: object, room: str) -> list[Any]:
        return list(calls["participants"])

    async def update_participant_attributes(node: object, room: str, identity: str, attributes: dict[str, str]) -> None:
        calls["updated"].append((identity, attributes))

    async def mute_participant_mic(node: object, room: str, identity: str) -> None:
        calls["muted"].append(identity)

    async def remove_participant(node: object, room: str, identity: str) -> None:
        calls["removed"].append(identity)

    async def update_participant_name(node: object, room: str, identity: str, name: str) -> None:
        calls["renamed"].append((identity, name))

    monkeypatch.setattr(livekit_service, "create_room", create_room)
    monkeypatch.setattr(livekit_service, "delete_room", delete_room)
    monkeypatch.setattr(livekit_service, "list_participants", list_participants)
    monkeypatch.setattr(livekit_service, "update_participant_attributes", update_participant_attributes)
    monkeypatch.setattr(livekit_service, "mute_participant_mic", mute_participant_mic)
    monkeypatch.setattr(livekit_service, "remove_participant", remove_participant)
    monkeypatch.setattr(livekit_service, "update_participant_name", update_participant_name)
    return calls


async def test_create_and_join(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(name="demo", creator_id="alice"))
    assert info.is_host is True
    assert info.room_num
    assert info.token.count(".") == 2
    assert info.sfu_ws_url == "ws://localhost:7880"

    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.sfu_id == "sfu-test"
    assert row.status == 1

    member = await room_service.join_room(session, JoinRoomParams(room_num=info.room_num, user_id="bob"))
    assert member.is_host is False
    host = await room_service.join_room(session, JoinRoomParams(room_num=info.room_num, user_id="alice"))
    assert host.is_host is True
    assert fake_livekit["created"] == [info.room_num]


async def test_join_password_guard(session: AsyncSession) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice", password="pw"))
    with pytest.raises(ForbiddenError):
        await room_service.join_room(
            session,
            JoinRoomParams(room_num=info.room_num, user_id="bob", password="bad"),
        )
    joined = await room_service.join_room(
        session,
        JoinRoomParams(room_num=info.room_num, user_id="bob", password="pw"),
    )
    assert joined.room_num == info.room_num


async def test_close_room_host_only(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))
    with pytest.raises(ForbiddenError):
        await room_service.close_room(session, CloseRoomParams(room_num=info.room_num, user_id="bob"))
    closed = await room_service.close_room(session, CloseRoomParams(room_num=info.room_num, user_id="alice"))
    assert closed is True
    assert fake_livekit["deleted"] == [info.room_num]

    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.status == 2


async def test_transfer_host(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))
    ok = await room_service.transfer_host_to(
        session,
        HostTransferParams(room_num=info.room_num, user_id="alice", target_id="bob"),
    )
    assert ok is True
    assert fake_livekit["updated"] == [
        ("bob", {"isHost": "true"}),
        ("alice", {"isHost": "false"}),
    ]
    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.creator_id == "bob"


async def test_mute_all_skips_host_and_hidden(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))
    fake_livekit["participants"].extend(
        [_participant("alice"), _participant("bob"), _participant("stt-agent", hidden=True)]
    )
    ok = await room_service.mute_all(session, MuteAllParams(room_num=info.room_num, user_id="alice"))
    assert ok is True
    assert fake_livekit["muted"] == ["bob"]


async def test_remove_participant(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))
    with pytest.raises(ForbiddenError):
        await room_service.remove_participant(
            session,
            RemoveParticipantParams(room_num=info.room_num, user_id="bob", target_id="alice"),
        )
    ok = await room_service.remove_participant(
        session,
        RemoveParticipantParams(room_num=info.room_num, user_id="alice", target_id="bob"),
    )
    assert ok is True
    assert fake_livekit["removed"] == ["bob"]


async def test_schedule_and_join_creates_room(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    start = datetime.now(UTC) - timedelta(minutes=5)
    info = await room_service.schedule_room(
        session,
        ScheduleRoomParams(name="sched", creator_id="alice", scheduled_start=start),
    )
    assert info.status == 0
    assert info.sfu_id == ""
    assert fake_livekit["created"] == []

    joined = await room_service.join_room(session, JoinRoomParams(room_num=info.room_num, user_id="alice"))
    assert joined.is_host is True
    assert fake_livekit["created"] == [info.room_num]

    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.status == 1
    assert row.sfu_id == "sfu-test"


async def test_scheduled_join_before_host_guard(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    start = datetime.now(UTC) + timedelta(hours=1)
    info = await room_service.schedule_room(
        session,
        ScheduleRoomParams(
            creator_id="alice",
            scheduled_start=start,
            allow_join_before_host=False,
        ),
    )
    with pytest.raises(ForbiddenError):
        await room_service.join_room(session, JoinRoomParams(room_num=info.room_num, user_id="bob"))
    assert fake_livekit["created"] == []


async def test_cancel_scheduled_room(session: AsyncSession) -> None:
    start = datetime.now(UTC) + timedelta(hours=1)
    info = await room_service.schedule_room(session, ScheduleRoomParams(creator_id="alice", scheduled_start=start))
    with pytest.raises(ForbiddenError):
        await room_service.cancel_scheduled_room(session, CancelScheduleParams(room_num=info.room_num, user_id="bob"))
    cancelled = await room_service.cancel_scheduled_room(
        session, CancelScheduleParams(room_num=info.room_num, user_id="alice")
    )
    assert cancelled is True

    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.status == 2

    rooms = await room_service.list_rooms(session, "alice")
    assert all(room.room_num != info.room_num for room in rooms)


async def test_mute_and_rename_participant(session: AsyncSession, fake_livekit: dict[str, list[Any]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))

    with pytest.raises(ForbiddenError):
        await room_service.mute_participant(
            session,
            MuteParticipantParams(room_num=info.room_num, user_id="bob", target_id="alice"),
        )

    muted = await room_service.mute_participant(
        session,
        MuteParticipantParams(room_num=info.room_num, user_id="alice", target_id="bob"),
    )
    assert muted is True
    assert fake_livekit["muted"] == ["bob"]

    renamed = await room_service.rename_participant(
        session,
        RenameParticipantParams(room_num=info.room_num, user_id="alice", target_id="bob", name="鲍勃"),
    )
    assert renamed is True
    assert fake_livekit["renamed"] == [("bob", "鲍勃")]
