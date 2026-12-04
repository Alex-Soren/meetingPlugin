from __future__ import annotations

from meeting.stt import settings as stt_settings


def test_resolve_device_prefers_cuda(monkeypatch) -> None:
    monkeypatch.setattr(stt_settings, "cuda_unavailable_reason", lambda device="cuda:0": None)
    assert stt_settings.resolve_device("auto") == "cuda:0"
    assert stt_settings.resolve_device("cuda") == "cuda:0"
    assert stt_settings.resolve_device("cuda:1") == "cuda:1"


def test_resolve_device_falls_back_to_cpu(monkeypatch) -> None:
    monkeypatch.setattr(stt_settings, "cuda_unavailable_reason", lambda device="cuda:0": "no cuda")
    assert stt_settings.resolve_device("auto") == "cpu"
    assert stt_settings.resolve_device("cuda:0") == "cpu"
    assert stt_settings.resolve_device("cpu") == "cpu"


def test_resolve_device_keeps_non_cuda() -> None:
    assert stt_settings.resolve_device("") == "cpu"
    assert stt_settings.resolve_device("mps") == "mps"
