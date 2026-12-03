# meetingPlugin

基于**官方 LiveKit（零 fork）**的纯会议系统：单 MCS 控制面 + 多 SFU 池化调度 + 实时字幕 + AI 纪要，Web / 移动 H5 / 桌面壳三端一套代码。

## 技术栈

| 层 | 选型 |
|---|---|
| 控制面 MCS | Python 3.13 · FastAPI · Pydantic v2 · Typer CLI |
| 数据 | SQLAlchemy 2.x(async) + Alembic · PostgreSQL 16 · Redis 7 |
| 媒体面 | 官方 livekit-server（版本锁定，不 fork/不 vendored） |
| 字幕/纪要 | STT worker（FunASR/sherpa + Ollama），与 MCS 同库双入口 |
| 后端工程 | Poetry · pytest / pytest-asyncio · Ruff · mypy · pre-commit |
| 前端 | React 18 · 官方 livekit-client · @livekit/track-processors · Tauri 壳 |
| 部署 | Docker Compose（单机） / K8s（可选）· 官方 livekit / redis / postgres / ollama 镜像 |

## Quick Start

```bash
# 1) 本地依赖组件（PostgreSQL / Redis / LiveKit / Ollama）
cp deploy/dev/.env.dev.example deploy/dev/.env.dev
docker compose --env-file deploy/dev/.env.dev -f deploy/local/docker-compose.local.yml up -d

# 2) Python 环境（conda py313 + Poetry in-project venv）
conda create -n py313 python=3.13 -y
conda run -n py313 which python          # 取输出路径
pip install poetry
# 若 poetry 不在 PATH：把 Python 安装目录及其 Scripts 目录加入 PATH，或统一用 python -m poetry
poetry config virtualenvs.in-project true
poetry env use /path/to/miniconda3/envs/py313/bin/python
poetry install                            # 仅控制面依赖
# poetry install --with stt               # 需要字幕/纪要 worker 时

# 3) 配置与迁移
cp config_example.yaml config.yaml        # 按本机修改 database/redis/livekit
poetry run alembic -c meeting/db/alembic.ini upgrade head

# 4) 启动 MCS
poetry run uvicorn meeting.main:app --reload --host 0.0.0.0 --port 18000
# Swagger: http://127.0.0.1:18000/docs   OpenAPI: http://127.0.0.1:18000/openapi.json

# 5) 启动 STT worker（可选，字幕/纪要）
poetry run meeting stt
```

## 常用验证命令

```bash
poetry run pytest
poetry run ruff check .
poetry run mypy meeting
poetry run meeting config-check
poetry run meeting create-user alice your-password host   # JWT 鉴权账号
poetry run meeting export-openapi          # 导出 contracts/openapi.yaml
```

前端：

```bash
cd web
npm install
npm run build
npm run dev                                # http://localhost:8010
```

## 目录

```
meeting/            Python 包：main(FastAPI) / cli(Typer) / config / schemas / api / services / db / core / stt
deploy/             compose（local/dev） + livekit.yaml + nginx.conf
contracts/          OpenAPI 单一源导出（由 meeting/schemas 生成）
web/               React 三端 + src-tauri 桌面壳
docs/              architecture / constraints / modules(设计+验收) / phases(分阶段验收) / prompt / changelog
.ai/skills/        AI 技能实体（.zcode/.claude/.opencode 由脚本建 Junction）
```

## 文档

- 架构总览：[docs/architecture.md](docs/architecture.md)
- 约束细则：[docs/constraints/](docs/constraints/)
- 分模块验收：[docs/modules/](docs/modules/)
- 分阶段验收：[docs/phases/](docs/phases/)
- 变更登记：[docs/changelog.md](docs/changelog.md)
- 完整索引：[docs/README.md](docs/README.md)
