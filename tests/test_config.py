from __future__ import annotations

from pathlib import Path

from meeting.config import load_settings


def test_defaults_when_missing(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("MEETING_DATABASE_URL", raising=False)
    settings = load_settings(tmp_path / "missing.yaml")
    assert settings.env == "dev"
    assert settings.timezone == "Asia/Shanghai"
    assert settings.stt.engine == "funasr"


def test_reads_yaml(tmp_path: Path) -> None:
    cfg = tmp_path / "config.yaml"
    cfg.write_text(
        "env: test\ntimezone: UTC\nsecurity:\n  jwt_secret: test-secret\n",
        encoding="utf-8",
    )
    settings = load_settings(cfg)
    assert settings.env == "test"
    assert settings.timezone == "UTC"


def test_env_override(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("MEETING_DATABASE_URL", "postgresql+asyncpg://u:p@db:5432/x")
    settings = load_settings(tmp_path / "missing.yaml")
    assert settings.database.url == "postgresql+asyncpg://u:p@db:5432/x"
