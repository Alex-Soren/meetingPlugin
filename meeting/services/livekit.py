"""官方 livekit-api 封装：入会 token 签发（零 fork，不持有全局密钥给客户端）。

MCS 用 SFU 的 api_key/api_secret 签发短时 token；STT/前端只拿 token。
"""

from __future__ import annotations

from livekit import api

from meeting.config import get_settings


def build_join_token(
    room: str,
    identity: str,
    *,
    name: str = "",
    can_publish: bool = True,
    hidden: bool = False,
) -> str:
    settings = get_settings()
    token = api.AccessToken(settings.livekit.api_key, settings.livekit.api_secret)
    grants = api.VideoGrants(
        room_join=True,
        room=room,
        can_publish=can_publish,
        can_subscribe=True,
        hidden=hidden,
    )
    token.with_identity(identity).with_name(name or identity).with_grants(grants)
    return token.to_jwt()
