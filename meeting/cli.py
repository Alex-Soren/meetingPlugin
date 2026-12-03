"""meetingPlugin CLI（Typer）。

入口：`poetry run meeting --help`；console script 见 pyproject `[project.scripts]`。
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import typer
import yaml

from meeting.config import load_settings

app = typer.Typer(help="meetingPlugin 控制面 CLI", no_args_is_help=True)

_REPO_ROOT = Path(__file__).resolve().parent.parent


@app.command("config-check")
def config_check() -> None:
    """读取并校验 config.yaml，打印脱敏摘要。"""
    settings = load_settings()
    database_host = settings.database.url.rsplit("@", 1)[-1]
    typer.echo(f"config ok: env={settings.env} timezone={settings.timezone} db={database_host}")
    typer.echo(f"livekit nodes={len(settings.livekit.nodes)} engine={settings.stt.engine}")


@app.command("export-openapi")
def export_openapi(output: Path = _REPO_ROOT / "contracts" / "openapi.yaml") -> None:
    """由 FastAPI 导出 OpenAPI 到 contracts/openapi.yaml（前端 client 生成源）。"""
    from meeting.main import create_app

    spec = create_app().openapi()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(yaml.safe_dump(spec, sort_keys=False, allow_unicode=True), encoding="utf-8")
    typer.echo(f"openapi exported: {output}")


@app.command("migrate")
def migrate(revision: str = "head") -> None:
    """执行 Alembic 迁移（默认 upgrade head）。"""
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(_REPO_ROOT / "meeting" / "db" / "alembic.ini"))
    command.upgrade(cfg, revision)
    typer.echo(f"migrated: {revision}")


@app.command("run")
def run(host: str = "0.0.0.0", port: int = 18000, reload: bool = False) -> None:
    """启动 MCS（uvicorn）。"""
    import uvicorn

    uvicorn.run("meeting.main:app", host=host, port=port, reload=reload)


@app.command("stt")
def stt() -> None:
    """启动 STT worker（需 poetry install --extras stt + PyTorch）。"""
    try:
        import torch  # noqa: F401
    except ModuleNotFoundError as exc:
        typer.echo(
            "STT worker 缺少 PyTorch：CPU 版执行 "
            "pip install torch --index-url https://download.pytorch.org/whl/cpu；"
            "GPU 版请按 CUDA 版本安装对应 torch",
            err=True,
        )
        raise typer.Exit(code=1) from exc
    try:
        from meeting.worker import main as worker_main
    except ModuleNotFoundError as exc:
        typer.echo("STT worker 依赖未安装：请先执行 poetry install --extras stt", err=True)
        raise typer.Exit(code=1) from exc
    worker_main()


@app.command("sync-skills")
def sync_skills() -> None:
    """同步 .ai/skills 到各 agent 端（Windows Junction / Unix symlink）。"""
    script = _REPO_ROOT / "scripts" / "sync_agent_skills.sh"
    result = subprocess.run(["bash", str(script)], check=False)
    sys.exit(result.returncode)


@app.command("print-config")
def print_config() -> None:
    """打印完整配置（调试用，会含敏感项，勿在公共环境执行）。"""
    typer.echo(json.dumps(load_settings().model_dump(), ensure_ascii=False, indent=2))


@app.command("create-user")
def create_user(username: str, password: str, role: str = "member") -> None:
    """创建或重置用户（JWT 鉴权用）。"""
    import asyncio

    from meeting.db.session import get_session_factory
    from meeting.services.auth import upsert_user

    async def _run() -> None:
        factory = get_session_factory()
        async with factory() as session:
            user = await upsert_user(session, username, password, role)
            typer.echo(f"user upserted: {user.username} role={user.role}")

    asyncio.run(_run())
