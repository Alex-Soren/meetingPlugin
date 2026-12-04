"""配置加载：config.yaml 为唯一入口，敏感项可被环境变量覆盖。

约定：
- `config_example.yaml` 入库且只含占位；真实 `config.yaml` 不入库。
- `MEETING_CONFIG` 可指定配置文件路径。
- `MEETING_DATABASE_URL` / `MEETING_REDIS_URL` / `MEETING_LIVEKIT_API_KEY`
  / `MEETING_LIVEKIT_API_SECRET` 覆盖对应字段（便于容器环境）。
"""

from __future__ import annotations

import os
import secrets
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
    # 浏览器/客户端实际连接的地址；留空时回退 ws_url（本机开发）。
    # 必须是 wss://host 形式，不带 /rtc，livekit-client 会自行追加。
    public_ws_url: str = ""
    metrics_url: str
    capacity: NodeCapacity = Field(default_factory=NodeCapacity)


class LiveKitConfig(BaseModel):
    api_key: str = ""
    api_secret: str = ""
    # LiveKit token 只用于建立/恢复连接；会议权限由 MCS room session 判定
    token_ttl_seconds: int = 3600
    nodes: list[LiveKitNode] = Field(default_factory=list)


class STTConfig(BaseModel):
    engine: str = "funasr"
    # auto：优先 CUDA，CUDA 不可用（CPU 版 torch/无驱动/显存异常）自动降级 CPU；
    # 也可显式写 cuda:0 或 cpu。容器部署时由 Docker GPU runtime 决定显卡是否可见。
    device: str = "auto"
    model_dir: str = "./models"
    ollama_url: str = "http://localhost:11434"
    summary_model: str = "qwen2.5:3b"
    # worker 控制面（MCS 调 worker，worker 对外提供 /v1/jobs 与 /v1/summary）
    worker_url: str = "http://127.0.0.1:18090"
    worker_host: str = "127.0.0.1"
    worker_port: int = 18090
    # 非空时 worker 校验 X-Worker-Token；跨机部署必须设置
    worker_token: str = ""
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
    # 生产/多实例必须配置；dev 留空时启动期生成随机密钥
    jwt_secret: str = ""
    jwt_ttl_seconds: int = 86400
    # 入会后调用会控/成员/纪要接口的会话 token
    session_ttl_seconds: int = 12 * 3600
    # 创建/预约时发给创建者的 host token，用于以主持人身份入会/修改预约
    host_token_ttl_seconds: int = 30 * 24 * 3600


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
    if value := os.environ.get("MEETING_STT_WORKER_TOKEN"):
        put("stt", "worker_token", value)
    if value := os.environ.get("MEETING_LIVEKIT_PUBLIC_WS_URL"):
        # 容器/网关部署时统一覆盖所有节点的浏览器连接地址（wss://域名，不带 /rtc）。
        block = data.get("livekit")
        if isinstance(block, dict):
            nodes = block.get("nodes")
            if isinstance(nodes, list):
                for node in nodes:
                    if isinstance(node, dict):
                        node["public_ws_url"] = value


def _dev_jwt_secret() -> str:
    """开发环境持久化随机密钥，避免每次重启让已保存的 host token 全部失效。"""
    path = Path(os.environ.get("MEETING_DEV_SECRET_FILE", ".meeting-dev-jwt-secret"))
    try:
        if path.exists():
            value = path.read_text(encoding="utf-8").strip()
            if value:
                return value
        value = secrets.token_urlsafe(32)
        path.write_text(value, encoding="utf-8")
        return value
    except OSError:
        # 只读目录等场景退回临时密钥：本次进程可用，重启失效。
        return secrets.token_urlsafe(32)


def load_settings(path: str | Path | None = None) -> Settings:
    """读取并校验配置；开发环境允许缺省，生产必须提供密钥。"""
    config_path = Path(path) if path is not None else _config_path()
    data: dict[str, Any] = {}
    if config_path.exists():
        raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            data = raw
    _apply_env(data)
    settings = Settings.model_validate(data)
    if not settings.security.jwt_secret:
        if settings.env == "dev":
            settings.security.jwt_secret = _dev_jwt_secret()
        else:
            raise RuntimeError("security.jwt_secret is required outside dev (MEETING_JWT_SECRET)")
    if settings.env != "dev" and not settings.livekit.api_secret:
        raise RuntimeError("livekit.api_secret is required outside dev (MEETING_LIVEKIT_API_SECRET)")
    return settings


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return load_settings()
