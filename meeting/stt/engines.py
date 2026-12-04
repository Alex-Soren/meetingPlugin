"""流式 ASR 引擎封装（FunASR 主 / sherpa 兜底）。

对上层暴露统一接口：feed(PCM16) -> 累计文本，finish() 冲刷句尾，
reset() 结束当前句。模型加载延迟到首次使用。
"""

from __future__ import annotations

import glob
import logging
import os
import threading
from collections.abc import Callable
from typing import Any, Protocol

import numpy as np

from .settings import STTSettings, resolve_device

logger = logging.getLogger(__name__)


class ASRSession(Protocol):
    name: str

    def feed(self, pcm16: np.ndarray) -> str: ...

    def finish(self) -> str: ...

    def reset(self) -> None: ...

    def close(self) -> None: ...


class _FunASRModelHolder:
    """模型进程内共享：每路只保留自己的 cache，避免重复占显存。"""

    _lock = threading.Lock()
    _instances: dict[tuple[str, str], _FunASRModelHolder] = {}

    def __init__(self, model: str, device: str) -> None:
        from funasr import AutoModel

        self.device = resolve_device(device)
        logger.info("loading FunASR model=%s device=%s", model, self.device)
        try:
            self.model = AutoModel(model=model, device=self.device, disable_update=True)
        except Exception:
            if not self.device.startswith("cuda"):
                raise
            logger.exception("FunASR 在 %s 加载失败，降级 CPU 重试", self.device)
            self.device = "cpu"
            self.model = AutoModel(model=model, device="cpu", disable_update=True)
        self.infer_lock = threading.Lock()

    @classmethod
    def get(cls, model: str, device: str) -> _FunASRModelHolder:
        resolved = resolve_device(device)
        with cls._lock:
            holder = cls._instances.get((model, resolved))
            if holder is None:
                holder = cls(model, resolved)
                cls._instances[(model, resolved)] = holder
                if holder.device != resolved:
                    # 构造期降级过：同时按实际设备缓存，避免下次再撞一次 CUDA。
                    cls._instances[(model, holder.device)] = holder
            return holder


class FunASRSession:
    name = "funasr"

    def __init__(self, holder: _FunASRModelHolder) -> None:
        self._holder = holder
        self._cache: dict[str, Any] = {}
        self._text = ""

    def feed(self, pcm16: np.ndarray) -> str:
        if pcm16.size == 0:
            return self._text
        audio = pcm16.astype(np.float32) / 32768.0
        with self._holder.infer_lock:
            res = self._holder.model.generate(
                input=audio,
                cache=self._cache,
                is_final=False,
                chunk_size=[0, 10, 5],
                encoder_chunk_look_back=4,
                decoder_chunk_look_back=1,
                disable_pbar=True,
            )
        if isinstance(res, list):
            delta = "".join(str(item.get("text", "")) for item in res)
        elif isinstance(res, dict):
            delta = str(res.get("text", ""))
        else:
            delta = ""
        if delta:
            self._text += delta
        return self._text

    def finish(self) -> str:
        # FunASR 流式模型需要 is_final 才会吐出最后一个 token。
        with self._holder.infer_lock:
            res = self._holder.model.generate(
                input=np.zeros(960, dtype=np.float32),
                cache=self._cache,
                is_final=True,
                chunk_size=[0, 10, 5],
                encoder_chunk_look_back=4,
                decoder_chunk_look_back=1,
                disable_pbar=True,
            )
        if isinstance(res, list):
            delta = "".join(str(item.get("text", "")) for item in res)
        elif isinstance(res, dict):
            delta = str(res.get("text", ""))
        else:
            delta = ""
        if delta:
            self._text += delta
        return self._text

    def reset(self) -> None:
        self._cache = {}
        self._text = ""

    def close(self) -> None:
        self._cache = {}
        self._text = ""


def _pick_model_file(model_dir: str, name: str) -> str:
    for suffix in (".int8.onnx", ".onnx"):
        path = os.path.join(model_dir, name + suffix)
        if os.path.exists(path):
            return path
    matches = sorted(glob.glob(os.path.join(model_dir, name + "*.onnx")))
    if not matches:
        raise FileNotFoundError(f"{name}.int8.onnx/.onnx not found in {model_dir}")
    return matches[0]


class SherpaSession:
    name = "sherpa"

    def __init__(self, model_dir: str) -> None:
        import sherpa_onnx

        if not model_dir:
            raise ValueError("sherpa model dir is required for sherpa engine")
        self._recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=os.path.join(model_dir, "tokens.txt"),
            encoder=_pick_model_file(model_dir, "encoder-epoch-99-avg-1"),
            decoder=_pick_model_file(model_dir, "decoder-epoch-99-avg-1"),
            joiner=_pick_model_file(model_dir, "joiner-epoch-99-avg-1"),
            num_threads=2,
            sample_rate=16000,
            feature_dim=80,
            decoding_method="greedy_search",
            provider="cpu",
            enable_endpoint_detection=False,
        )
        self._stream = self._recognizer.create_stream()

    def feed(self, pcm16: np.ndarray) -> str:
        if pcm16.size == 0:
            return ""
        samples = pcm16.astype(np.float32) / 32768.0
        self._stream.accept_waveform(16000, samples)
        while self._recognizer.is_ready(self._stream):
            self._recognizer.decode_stream(self._stream)
        return str(self._recognizer.get_result(self._stream))

    def finish(self) -> str:
        if self._stream is None:
            return ""
        self._stream.accept_waveform(16000, np.zeros(960, dtype=np.float32))
        while self._recognizer.is_ready(self._stream):
            self._recognizer.decode_stream(self._stream)
        return str(self._recognizer.get_result(self._stream))

    def reset(self) -> None:
        self._stream = self._recognizer.create_stream()

    def close(self) -> None:
        self._stream = None


def preload_engine(settings: STTSettings) -> str:
    """入会前预热，避免第一条轨道丢开头音频；auto 模式 FunASR 失败回落 sherpa。"""
    if settings.engine in ("auto", "funasr"):
        try:
            holder = _FunASRModelHolder.get(settings.funasr_model, settings.device)
            logger.info("engine preloaded: funasr device=%s", holder.device)
            return "funasr"
        except Exception:
            if settings.engine == "funasr":
                raise
            logger.exception("FunASR preload failed, falling back to sherpa")
    session = SherpaSession(settings.sherpa_model_dir)
    session.close()
    logger.info("engine preloaded: sherpa")
    return "sherpa"


class _PunctuationHolder:
    """ct-punc 进程内共享；只在 final 段调用。"""

    _lock = threading.Lock()
    _instances: dict[tuple[str, str], _PunctuationHolder] = {}

    def __init__(self, model: str, device: str) -> None:
        from funasr import AutoModel

        self.device = resolve_device(device)
        logger.info("loading punctuation model=%s device=%s", model, self.device)
        try:
            self.model = AutoModel(model=model, device=self.device, disable_update=True)
        except Exception:
            if not self.device.startswith("cuda"):
                raise
            logger.exception("标点模型在 %s 加载失败，降级 CPU 重试", self.device)
            self.device = "cpu"
            self.model = AutoModel(model=model, device="cpu", disable_update=True)
        self.lock = threading.Lock()

    @classmethod
    def get(cls, model: str, device: str) -> _PunctuationHolder:
        resolved = resolve_device(device)
        with cls._lock:
            holder = cls._instances.get((model, resolved))
            if holder is None:
                holder = cls(model, resolved)
                cls._instances[(model, resolved)] = holder
                if holder.device != resolved:
                    cls._instances[(model, holder.device)] = holder
            return holder

    def restore(self, text: str) -> str:
        if not text:
            return text
        with self.lock:
            res = self.model.generate(input=text, disable_pbar=True)
        if isinstance(res, list) and res:
            return str(res[0].get("text", text))
        return str(res.get("text", text)) if isinstance(res, dict) else text


def build_punctuation(settings: STTSettings) -> Callable[[str], str] | None:
    if settings.punctuation in ("", "off", "none"):
        return None
    try:
        holder = _PunctuationHolder.get(settings.punctuation, settings.device)
        return holder.restore
    except Exception:
        logger.exception("punctuation model unavailable, subtitles will be unpunctuated")
        return None


def build_session(settings: STTSettings) -> ASRSession:
    if settings.engine == "sherpa":
        return SherpaSession(settings.sherpa_model_dir)

    if settings.engine in ("auto", "funasr"):
        try:
            holder = _FunASRModelHolder.get(settings.funasr_model, settings.device)
            return FunASRSession(holder)
        except Exception:
            if settings.engine == "funasr":
                raise
            logger.exception("FunASR unavailable, falling back to sherpa")

    return SherpaSession(settings.sherpa_model_dir)
