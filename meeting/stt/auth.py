"""Agent token 签发：MCS 可直接传 token，手动启动时用 API key/secret 自签。"""

from __future__ import annotations

from datetime import timedelta

from .settings import STTSettings


def build_agent_token(settings: STTSettings) -> str:
    if settings.token:
        return settings.token
    if not (settings.api_key and settings.api_secret):
        raise ValueError("LIVEKIT_TOKEN or LIVEKIT_API_KEY/LIVEKIT_API_SECRET is required")

    from livekit.api import AccessToken, VideoGrants

    return (
        AccessToken(settings.api_key, settings.api_secret)
        .with_identity(settings.identity)
        .with_grants(
            VideoGrants(
                room_join=True,
                room=settings.room,
                agent=True,
                hidden=True,
                can_publish=False,
                can_subscribe=True,
                can_publish_data=True,
            )
        )
        .with_ttl(timedelta(hours=6))
        .to_jwt()
    )
