"""STT worker 运行配置：由 meeting.config 派生，按房间覆盖地址/token。"""

from __future__ import annotations

from dataclasses import dataclass

from meeting.config import get_settings


@dataclass(frozen=True)
class STTSettings:
    livekit_url: str
    room: str
    identity: str
    token: str
    api_key: str
    api_secret: str

    engine: str
    funasr_model: str
    sherpa_model_dir: str
    language: str
    device: str
    punctuation: str
    include_screen_audio: bool

    redis_url: str
    sink: str
    transcript_ttl_sec: int = 7 * 24 * 3600

    sample_rate: int = 16000
    chunk_ms: int = 600
    silence_ms: int = 600
    rms_threshold: float = 0.008

    @property
    def chunk_samples(self) -> int:
        return self.sample_rate * self.chunk_ms // 1000

    @property
    def silence_samples(self) -> int:
        return self.sample_rate * self.silence_ms // 1000

    @classmethod
    def from_app(
        cls,
        room: str,
        identity: str,
        *,
        livekit_url: str | None = None,
        token: str | None = None,
        engine: str | None = None,
        sink: bool = True,
    ) -> STTSettings:
        app = get_settings()
        url = livekit_url or (app.livekit.nodes[0].ws_url if app.livekit.nodes else "")
        return cls(
            livekit_url=url,
            room=room,
            identity=identity,
            token=token or "",
            api_key=app.livekit.api_key,
            api_secret=app.livekit.api_secret,
            engine=(engine or app.stt.engine).lower(),
            funasr_model=app.stt.funasr_model,
            sherpa_model_dir=app.stt.sherpa_model_dir,
            language=app.stt.language,
            device=app.stt.device,
            punctuation=app.stt.punctuation,
            include_screen_audio=app.stt.include_screen_audio,
            redis_url=app.redis.url,
            sink="redis" if (sink and app.redis.url) else "none",
            transcript_ttl_sec=app.stt.transcript_ttl_sec,
            sample_rate=app.stt.sample_rate,
            chunk_ms=app.stt.chunk_ms,
            silence_ms=app.stt.silence_ms,
            rms_threshold=app.stt.rms_threshold,
        )
