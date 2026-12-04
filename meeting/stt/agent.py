"""字幕 Agent：以 LiveKit 隐藏参与者身份入会，按音频轨道识别并发布 transcription。"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Callable

import numpy as np
from livekit import rtc

from .engines import ASRSession, build_punctuation, build_session, preload_engine
from .settings import STTSettings
from .sink import TranscriptEvent, TranscriptSink

logger = logging.getLogger(__name__)


class TrackSession:
    """一条音频轨道：缓冲 600ms、能量 VAD 切句、发布 interim/final。"""

    def __init__(
        self,
        settings: STTSettings,
        room: rtc.Room,
        participant_identity: str,
        track_sid: str,
        engine: ASRSession,
        sink: TranscriptSink,
        punctuation: Callable[[str], str] | None = None,
    ) -> None:
        self.settings = settings
        self.room = room
        self.participant_identity = participant_identity
        self.track_sid = track_sid
        self.engine = engine
        self.sink = sink
        self.punctuation = punctuation

        self._buffer = np.empty(0, dtype=np.int16)
        self._total_samples = 0
        self._fed_samples = 0
        self._silence_samples = 0
        self._sentence_text = ""
        self._sentence_start_ms = 0
        self._segment_id = uuid.uuid4().hex
        self._last_published = ""
        self._finalized = False

    async def run(self, track: rtc.Track) -> None:
        logger.info("track session start identity=%s track=%s", self.participant_identity, self.track_sid)
        try:
            stream = rtc.AudioStream(
                track,
                sample_rate=self.settings.sample_rate,
                num_channels=1,
                frame_size_ms=100,
            )
            async for event in stream:
                frame = event.frame
                pcm = np.frombuffer(frame.data, dtype=np.int16).copy()
                await self._on_pcm(pcm)
            await self._finalize_safely()
        except asyncio.CancelledError:
            # 停字幕/关会时任务会被取消；先把缓冲和最后一句刷出去，再让取消继续传播。
            await self._finalize_safely()
            raise
        except Exception:
            logger.exception(
                "track session failed identity=%s track=%s",
                self.participant_identity,
                self.track_sid,
            )
        finally:
            self.engine.close()
            logger.info("track session stop identity=%s track=%s", self.participant_identity, self.track_sid)

    async def _on_pcm(self, pcm: np.ndarray) -> None:
        if pcm.size == 0:
            return
        self._total_samples += pcm.size

        rms = float(np.sqrt(np.mean((pcm.astype(np.float32) / 32768.0) ** 2)))
        if rms < self.settings.rms_threshold:
            self._silence_samples += pcm.size
        else:
            self._silence_samples = 0

        self._buffer = np.concatenate([self._buffer, pcm]) if self._buffer.size else pcm
        while self._buffer.size >= self.settings.chunk_samples:
            chunk = self._buffer[: self.settings.chunk_samples]
            self._buffer = self._buffer[self.settings.chunk_samples :]
            await self._feed(chunk)

        if self._silence_samples >= self.settings.silence_samples and self._sentence_text:
            await self._finalize_sentence()

    async def _feed(self, chunk: np.ndarray) -> None:
        text = await asyncio.to_thread(self.engine.feed, chunk)
        self._fed_samples += chunk.size
        if not text or text == self._sentence_text:
            return
        if not self._sentence_text:
            self._sentence_start_ms = self._fed_samples * 1000 // self.settings.sample_rate
        self._sentence_text = text
        await self._publish(final=False)

    async def _drain_buffer(self) -> None:
        if self._buffer.size:
            chunk = self._buffer
            self._buffer = np.empty(0, dtype=np.int16)
            await self._feed(chunk)

    async def _drain_and_finalize(self) -> None:
        await self._finalize_safely()

    async def _finalize_safely(self) -> None:
        """幂等收尾：正常断流、取消、异常都只刷一次缓冲。"""
        if self._finalized:
            return
        self._finalized = True
        try:
            await self._finalize_sentence()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("finalize sentence failed track=%s", self.track_sid)

    async def _finalize_sentence(self) -> None:
        await self._drain_buffer()
        try:
            text = await asyncio.to_thread(self.engine.finish)
            if text:
                self._sentence_text = text
        except Exception:
            logger.exception("asr finish failed track=%s", self.track_sid)
        if self._sentence_text:
            await self._publish(final=True)
            self._reset_sentence()

    async def _publish(self, final: bool) -> None:
        if not self._sentence_text:
            return
        if not final and self._sentence_text == self._last_published:
            return

        text = self._sentence_text
        if final and self.punctuation is not None:
            try:
                text = await asyncio.to_thread(self.punctuation, text)
            except Exception:
                logger.exception("punctuation failed track=%s", self.track_sid)

        end_ms = self._total_samples * 1000 // self.settings.sample_rate
        segment = rtc.TranscriptionSegment(
            id=self._segment_id,
            text=text,
            start_time=self._sentence_start_ms,
            end_time=end_ms,
            language=self.settings.language,
            final=final,
        )
        transcription = rtc.Transcription(
            participant_identity=self.participant_identity,
            track_sid=self.track_sid,
            segments=[segment],
        )
        try:
            await self.room.local_participant.publish_transcription(transcription)
        except Exception:
            # 房间可能正在关闭：字幕发不出去，但 final 仍应落库供纪要使用。
            logger.exception("publish transcription failed track=%s", self.track_sid)

        self._last_published = text
        if final:
            try:
                await self.sink.emit(
                    TranscriptEvent(
                        room=self.settings.room,
                        participant_identity=self.participant_identity,
                        track_sid=self.track_sid,
                        segment_id=self._segment_id,
                        text=text,
                        start_ms=self._sentence_start_ms,
                        end_ms=end_ms,
                        language=self.settings.language,
                        engine=self.engine.name,
                        created_at_ms=int(time.time() * 1000),
                    )
                )
            except Exception:
                logger.exception("transcript sink emit failed track=%s", self.track_sid)

    def _reset_sentence(self) -> None:
        self._sentence_text = ""
        self._sentence_start_ms = 0
        self._segment_id = uuid.uuid4().hex
        self._last_published = ""
        self.engine.reset()


class SubtitleAgent:
    def __init__(self, settings: STTSettings, token: str) -> None:
        self.settings = settings
        self.token = token
        self.room = rtc.Room()
        self.sink: TranscriptSink | None = None
        self.punctuation: Callable[[str], str] | None = None
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._done = asyncio.Event()

    def _is_audio_source(self, publication: rtc.RemoteTrackPublication) -> bool:
        source = publication.source
        if source == rtc.TrackSource.SOURCE_MICROPHONE:
            return True
        return self.settings.include_screen_audio and source == rtc.TrackSource.SOURCE_SCREENSHARE_AUDIO

    def _maybe_start(
        self,
        track: rtc.Track,
        publication: rtc.RemoteTrackPublication,
        participant: rtc.RemoteParticipant,
    ) -> None:
        if track is None or track.kind != rtc.TrackKind.KIND_AUDIO:
            return
        if participant.identity == self.settings.identity:
            return
        if participant.kind == rtc.ParticipantKind.PARTICIPANT_KIND_AGENT:
            return
        if not self._is_audio_source(publication):
            return
        if track.sid in self._tasks:
            return
        if self.sink is None:
            return

        engine = build_session(self.settings)
        session = TrackSession(
            settings=self.settings,
            room=self.room,
            participant_identity=participant.identity,
            track_sid=track.sid,
            engine=engine,
            sink=self.sink,
            punctuation=self.punctuation,
        )
        self._tasks[track.sid] = asyncio.create_task(session.run(track), name=f"track-{track.sid}")
        self._tasks[track.sid].add_done_callback(
            lambda task: self._tasks.pop(track.sid, None) if self._tasks.get(track.sid) is task else None
        )

    async def run(self) -> None:
        from .sink import build_sink

        self.sink = build_sink(self.settings)
        # 模型加载/标点初始化是同步重活，放到线程里避免阻塞控制 API 的 event loop。
        await asyncio.to_thread(preload_engine, self.settings)
        self.punctuation = await asyncio.to_thread(build_punctuation, self.settings)

        @self.room.on("track_subscribed")
        def on_track_subscribed(track, publication, participant):  # type: ignore[no-untyped-def]
            self._maybe_start(track, publication, participant)

        @self.room.on("disconnected")
        def on_disconnected():  # type: ignore[no-untyped-def]
            self._done.set()

        logger.info("connecting room=%s agent=%s", self.settings.room, self.settings.identity)
        await self.room.connect(self.settings.livekit_url, self.token, rtc.RoomOptions(auto_subscribe=True))

        for participant in list(self.room.remote_participants.values()):
            for publication in list(participant.track_publications.values()):
                if publication.track is not None:
                    self._maybe_start(publication.track, publication, participant)

        try:
            await self._done.wait()
        finally:
            await self._shutdown()

    async def _shutdown(self) -> None:
        tasks = list(self._tasks.values())
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
        if self.room.isconnected():
            await self.room.disconnect()
        if self.sink is not None:
            await self.sink.close()
        logger.info("agent stopped room=%s", self.settings.room)
