"""配置加载：config.yaml 为唯一入口，敏感项可被环境变量覆盖。

约定：
- `config_example.yaml` 入库且只含占位；真实 `config.yaml` 不入库。
- `MEETING_CONFIG` 可指定配置文件路径。
- `MEETING_DATABASE_URL` / `MEETING_REDIS_URL` / `MEETING_LIVEKIT_API_KEY`
  / `MEETING_LIVEKIT_API_SECRET` 覆盖对应字段（便于容器环境）。
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field


class DatabaseConfig(BaseModel):
    url: str = "postgresql+asyncpg://meeting@localhost:55432/meeting"
    url_sync: str = "postgresql+psycopg2://meeting@localhost:55432/meeting"
    pool_size: int = 10
    max_overflow: int = 5


class RedisConfig(BaseModel):
    url: str = "redis://localhost:56379/0"
    broker_url: str = "redis://localhost:56379/1"
    backend_url: str = "redis://localhost:56379/2"
    cache_url: str = "redis://localhost:56379/3"


class NodeCapacity(BaseModel):
    rooms: int = 200
    participants: int = 1000
    publishers: int = 500
    tx_mbps: int = 2000
    rx_mbps: int = 2000


class LiveKitNode(BaseModel):
    name: str
    api_url: str
    ws_url: str
    metrics_url: str
    capacity: NodeCapacity = Field(default_factory=NodeCapacity)


class LiveKitConfig(BaseModel):
    api_key: str = ""
    api_secret: str = ""
    nodes: list[LiveKitNode] = Field(default_factory=list)


class STTConfig(BaseModel):
    engine: str = "funasr"
    # 默认 CPU 保证开箱即用；安装 CUDA 版 torch 后可改为 cuda:0
    device: str = "cpu"
    model_dir: str = "./models"
    ollama_url: str = "http://localhost:11434"
    summary_model: str = "qwen2.5:3b"
    # worker 控制面（MCS 调 worker，worker 对外提供 /v1/jobs 与 /v1/summary）
    worker_url: str = "http://127.0.0.1:18090"
    worker_host: str = "0.0.0.0"
    worker_port: int = 18090
    agent_identity: str = "stt-agent"
    language: str = "zh"
    punctuation: str = "ct-punc"
    include_screen_audio: bool = True
    funasr_model: str = "paraformer-zh-streaming"
    sherpa_model_dir: str = ""
    sample_rate: int = 16000
    chunk_ms: int = 600
    silence_ms: int = 600
    rms_threshold: float = 0.008
    transcript_ttl_sec: int = 7 * 24 * 3600
    summary_ttl_sec: int = 30 * 24 * 3600
    summary_auto_idle_sec: int = 600
    summary_max_chars: int = 12000


class RoomConfig(BaseModel):
    num_digits: int = 6
    empty_timeout: int = 300
    max_participants: int = 0
    sfu_strategy: str = "concentrated"
    metrics_interval_sec: int = 10
    auto_transfer_host: bool = True
    allow_join_before_host: bool = True


class StorageConfig(BaseModel):
    path: str = "./local_storage"


class SecurityConfig(BaseModel):
    jwt_secret: str = "dev-only-jwt-secret-change-in-production-0123456789"
    jwt_ttl_seconds: int = 86400


class Settings(BaseModel):
    database: DatabaseConfig = Field(default_factory=DatabaseConfig)
    redis: RedisConfig = Field(default_factory=RedisConfig)
    livekit: LiveKitConfig = Field(default_factory=LiveKitConfig)
    stt: STTConfig = Field(default_factory=STTConfig)
    room: RoomConfig = Field(default_factory=RoomConfig)
    storage: StorageConfig = Field(default_factory=StorageConfig)
    security: SecurityConfig = Field(default_factory=SecurityConfig)
    timezone: str = "Asia/Shanghai"
    env: str = "dev"


def _config_path() -> Path:
    return Path(os.environ.get("MEETING_CONFIG", "config.yaml"))


def _apply_env(data: dict[str, Any]) -> None:
    """把环境变量覆盖写进原始配置字典（仅敏感/部署相关项）。"""

    def put(section: str, key: str, value: str) -> None:
        block = data.get(section)
        if not isinstance(block, dict):
            block = {}
            data[section] = block
        block[key] = value

    if value := os.environ.get("MEETING_DATABASE_URL"):
        put("database", "url", value)
    if value := os.environ.get("MEETING_DATABASE_URL_SYNC"):
        put("database", "url_sync", value)
    if value := os.environ.get("MEETING_REDIS_URL"):
        put("redis", "url", value)
    if value := os.environ.get("MEETING_LIVEKIT_API_KEY"):
        put("livekit", "api_key", value)
    if value := os.environ.get("MEETING_LIVEKIT_API_SECRET"):
        put("livekit", "api_secret", value)
    if value := os.environ.get("MEETING_JWT_SECRET"):
        put("security", "jwt_secret", value)


def load_settings(path: str | Path | None = None) -> Settings:
    """读取并校验配置；文件缺失时使用安全默认值（便于单元测试）。"""
    config_path = Path(path) if path is not None else _config_path()
    data: dict[str, Any] = {}
    if config_path.exists():
        raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            data = raw
    _apply_env(data)
    return Settings.model_validate(data)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return load_settings()
