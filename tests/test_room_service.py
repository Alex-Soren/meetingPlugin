from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from meeting.core.errors import ForbiddenError
from meeting.db.models import Meeting
from meeting.schemas.room import CloseRoomParams, CreateRoomParams, JoinRoomParams
from meeting.services import livekit as livekit_service
from meeting.services import room as room_service


@pytest.fixture(autouse=True)
def fake_livekit(monkeypatch: pytest.MonkeyPatch) -> dict[str, list[object]]:
    calls: dict[str, list[object]] = {"created": [], "deleted": [], "updated": []}

    async def create_room(node: object, name: str, **kwargs: object) -> None:
        calls["created"].append(name)

    async def delete_room(node: object, name: str) -> None:
        calls["deleted"].append(name)

    async def list_participants(node: object, room: str) -> list[object]:
        return []

    async def update_participant_attributes(node: object, room: str, identity: str, attributes: dict[str, str]) -> None:
        calls["updated"].append((identity, attributes))

    monkeypatch.setattr(livekit_service, "create_room", create_room)
    monkeypatch.setattr(livekit_service, "delete_room", delete_room)
    monkeypatch.setattr(livekit_service, "list_participants", list_participants)
    monkeypatch.setattr(livekit_service, "update_participant_attributes", update_participant_attributes)
    return calls


async def test_create_and_join(session: AsyncSession, fake_livekit: dict[str, list[object]]) -> None:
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


async def test_close_room_host_only(session: AsyncSession, fake_livekit: dict[str, list[object]]) -> None:
    info = await room_service.create_room(session, CreateRoomParams(creator_id="alice"))
    with pytest.raises(ForbiddenError):
        await room_service.close_room(session, CloseRoomParams(room_num=info.room_num, user_id="bob"))
    closed = await room_service.close_room(session, CloseRoomParams(room_num=info.room_num, user_id="alice"))
    assert closed is True
    assert fake_livekit["deleted"] == [info.room_num]

    row = await session.scalar(select(Meeting).where(Meeting.room_num == info.room_num))
    assert row is not None
    assert row.status == 2
