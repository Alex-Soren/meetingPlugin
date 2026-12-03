"""ASR 引擎封装（阶段 5 搬 旧工程 stt_agent 的 FunASR/sherpa 实现）。

接口约定：流式 `accept(pcm)` 返回增量文本；句尾 `finish()` 冲刷最后一个 token。
FunASR 是主引擎（GPU），sherpa-onnx 14M int8 是 CPU 兜底。
"""

from __future__ import annotations

from typing import Protocol


class ASRSession(Protocol):
    def accept(self, pcm: bytes) -> str: ...

    def finish(self) -> str: ...


class FunASRSession:
    """阶段 5 实现：paraformer-zh-streaming + ct-punc。"""

    def __init__(self, model_dir: str = "", device: str = "cpu") -> None:
        try:
            import funasr  # noqa: F401
        except ImportError as exc:
            raise RuntimeError("funasr 未安装：poetry install --with stt") from exc
        self.model_dir = model_dir
        self.device = device
        raise NotImplementedError("FunASR 会话将在阶段 5 落地")

    def accept(self, pcm: bytes) -> str:
        raise NotImplementedError

    def finish(self) -> str:
        raise NotImplementedError


class SherpaSession:
    """阶段 5 实现：streaming-zipformer-zh-14M int8（CPU 兜底）。"""

    def __init__(self, model_dir: str = "", device: str = "cpu") -> None:
        try:
            import sherpa_onnx  # noqa: F401
        except ImportError as exc:
            raise RuntimeError("sherpa-onnx 未安装：poetry install --with stt") from exc
        self.model_dir = model_dir
        self.device = device
        raise NotImplementedError("sherpa 会话将在阶段 5 落地")

    def accept(self, pcm: bytes) -> str:
        raise NotImplementedError

    def finish(self) -> str:
        raise NotImplementedError


def create_session(engine: str, *, model_dir: str = "", device: str = "cpu") -> ASRSession:
    if engine == "sherpa":
        return SherpaSession(model_dir=model_dir, device=device)
    if engine == "funasr":
        return FunASRSession(model_dir=model_dir, device=device)
    raise ValueError(f"unknown ASR engine: {engine}")
