from __future__ import annotations

from meeting.services.livekit import build_join_token


def test_build_join_token() -> None:
    token = build_join_token("room-1", "user-1", name="Alice")
    assert isinstance(token, str)
    assert token.count(".") == 2


def test_build_agent_token_hidden() -> None:
    token = build_join_token("room-1", "stt-agent", can_publish=False, hidden=True)
    assert isinstance(token, str)
    assert token
