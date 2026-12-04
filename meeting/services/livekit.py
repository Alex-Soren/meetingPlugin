"""官方 livekit-api 封装：房间/参与者管理与入会 token（零 fork）。"""

from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

from livekit import api

from meeting.config import LiveKitNode, get_settings

logger = logging.getLogger(__name__)


def find_node(sfu_id: str) -> LiveKitNode | None:
    for node in get_settings().livekit.nodes:
        if node.name == sfu_id:
            return node
    return None


def build_join_token(
    room: str,
    identity: str,
    *,
    name: str = "",
    can_publish: bool = True,
    hidden: bool = False,
    is_host: bool = False,
    agent: bool = False,
    attributes: dict[str, str] | None = None,
) -> str:
    """签发入会 token；主持人权限由 MCS 判定，不向客户端下发 room_admin。"""
    settings = get_settings()
    token = api.AccessToken(settings.livekit.api_key, settings.livekit.api_secret)
    grants = api.VideoGrants(
        room_join=True,
        room=room,
        can_publish=can_publish,
        can_subscribe=True,
        # 成员举手/改名等前端 setAttributes 需要该权限
        can_update_own_metadata=True,
        hidden=hidden,
        agent=agent,
    )
    token.with_identity(identity).with_name(name or identity).with_grants(grants)
    token.with_ttl(timedelta(seconds=settings.livekit.token_ttl_seconds))
    if attributes:
        token.with_attributes(attributes)
    return token.to_jwt()


def _client(node: LiveKitNode) -> api.LiveKitAPI:
    settings = get_settings()
    return api.LiveKitAPI(node.api_url, settings.livekit.api_key, settings.livekit.api_secret)


async def create_room(
    node: LiveKitNode,
    name: str,
    *,
    metadata: str = "",
    empty_timeout: int = 300,
    max_participants: int = 0,
) -> None:
    client = _client(node)
    try:
        await client.room.create_room(
            api.CreateRoomRequest(
                name=name,
                metadata=metadata,
                empty_timeout=empty_timeout,
                max_participants=max_participants,
            )
        )
    finally:
        await client.aclose()


async def delete_room(node: LiveKitNode, name: str) -> None:
    client = _client(node)
    try:
        await client.room.delete_room(api.DeleteRoomRequest(room=name))
    except Exception:  # noqa: BLE001 - 房间可能已被空置回收
        logger.warning("delete livekit room failed: %s", name, exc_info=True)
    finally:
        await client.aclose()


async def list_participants(node: LiveKitNode, room: str) -> list[api.ParticipantInfo]:
    client = _client(node)
    try:
        response = await client.room.list_participants(api.ListParticipantsRequest(room=room))
        return list(response.participants)
    finally:
        await client.aclose()


async def list_rooms(node: LiveKitNode) -> list[api.Room]:
    client = _client(node)
    try:
        response = await client.room.list_rooms(api.ListRoomsRequest())
        return list(response.rooms)
    finally:
        await client.aclose()


async def update_participant_attributes(
    node: LiveKitNode, room: str, identity: str, attributes: dict[str, str]
) -> None:
    """服务端直接更新参与者 attributes（用于主持人转交）。"""
    client = _client(node)
    try:
        request = api.UpdateParticipantRequest(room=room, identity=identity)
        request.attributes.update(attributes)
        await client.room.update_participant(request)
    finally:
        await client.aclose()


async def update_room_metadata(node: LiveKitNode, room: str, metadata: str) -> None:
    client = _client(node)
    try:
        await client.room.update_room_metadata(api.UpdateRoomMetadataRequest(room=room, metadata=metadata))
    finally:
        await client.aclose()


async def update_participant_name(node: LiveKitNode, room: str, identity: str, name: str) -> None:
    client = _client(node)
    try:
        await client.room.update_participant(api.UpdateParticipantRequest(room=room, identity=identity, name=name))
    finally:
        await client.aclose()


async def mute_participant_mic(node: LiveKitNode, room: str, identity: str) -> None:
    """静音指定参与者已发布的麦克风轨道。"""
    client = _client(node)
    try:
        response = await client.room.list_participants(api.ListParticipantsRequest(room=room))
        for participant in response.participants:
            if participant.identity != identity:
                continue
            for track in participant.tracks:
                if track.source == api.TrackSource.MICROPHONE and not track.muted:
                    await client.room.mute_published_track(
                        api.MuteRoomTrackRequest(
                            room=room,
                            identity=identity,
                            track_sid=track.sid,
                            muted=True,
                        )
                    )
    finally:
        await client.aclose()


async def remove_participant(node: LiveKitNode, room: str, identity: str) -> None:
    client = _client(node)
    try:
        await client.room.remove_participant(api.RoomParticipantIdentity(room=room, identity=identity))
    finally:
        await client.aclose()


def room_metadata(attributes: dict[str, Any]) -> str:
    import json

    return json.dumps(attributes, ensure_ascii=False)
