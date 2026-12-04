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

## 预览

<p align="center">
  <img src="docs/assets/preview-meeting.jpg" alt="会中实时字幕" width="49%" />
  <img src="docs/assets/preview-home-summary.jpg" alt="首页历史纪要" width="49%" />
</p>

<p align="center">左：会中实时字幕；右：首页历史纪要（已结束会议）</p>

## 快速开始

```bash
# 1) 本地依赖组件（PostgreSQL / Redis / LiveKit / Ollama）
cp deploy/dev/.env.dev.example deploy/dev/.env.dev
# 按需修改 LIVEKIT_API_SECRET（必须与 deploy/livekit.yaml 的 keys 一致）、
# MEETING_JWT_SECRET、STT_WORKER_TOKEN、MEETING_PUBLIC_WS_URL
docker compose --env-file deploy/dev/.env.dev -f deploy/local/docker-compose.local.yml up -d

# 可选：整栈容器化（MCS 自动跑迁移，Web 内置 nginx，STT 需额外 ai profile）
# docker compose --env-file deploy/dev/.env.dev -f deploy/local/docker-compose.local.yml \
#   --profile app --profile ai up -d --build

# 2) Python 环境（conda py313 + Poetry in-project venv）
conda create -n py313 python=3.13 -y
conda run -n py313 which python          # 取输出路径
pip install poetry
# 若 poetry 不在 PATH：把 Python 安装目录及其 Scripts 目录加入 PATH，或统一用 python -m poetry
poetry config virtualenvs.in-project true
poetry env use /path/to/miniconda3/envs/py313/bin/python
poetry install                            # 仅控制面依赖
# poetry install --extras stt               # 需要字幕/纪要 worker 时

# 3) 配置与迁移
cp config_example.yaml config.yaml        # 按本机修改 database/redis/livekit
poetry run alembic -c meeting/db/alembic.ini upgrade head

# 4) 启动 MCS
poetry run uvicorn meeting.main:app --reload --host 0.0.0.0 --port 18000
# Swagger: http://127.0.0.1:18000/docs   OpenAPI: http://127.0.0.1:18000/openapi.json

# 5) 启动 STT worker（可选，字幕/纪要）
poetry run meeting stt
```

## 本机原生 LiveKit（推荐 Windows/Linux 调试）

Docker Desktop 的 UDP 是用户态转发，媒体画质和延迟会打折。推荐让 LiveKit 跑**官方原生进程**，PostgreSQL/Redis 继续用 Docker：

```bash
# 只启动依赖组件，停掉 Docker 里的 livekit
docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis

# 下载官方二进制到项目 .runtime/livekit（当前系统；--all 下载全部平台）
python scripts/fetch_livekit.py

# Windows PowerShell
powershell -File scripts/run_livekit_native.ps1 -NodeIp 192.168.20.97

# Windows Git Bash（与 PowerShell 等价，前台直接看 SFU 日志）
./scripts/run_livekit_native.sh --node-ip 192.168.20.97

# Linux
./scripts/run_livekit_native.sh --node-ip 192.168.1.10
```

`-NodeIp/--node-ip` 用客户端可达的宿主 LAN IP；仅本机测试可填 `127.0.0.1`。脚本会生成 `deploy/livekit.native.yaml`，MCS 的 `livekit.nodes` 指向 `localhost:7880` 即可。Linux 若坚持用 Docker，可使用 `deploy/local/docker-compose.livekit-host.yml` 走 host 网络。

完整混合部署、多 SFU、端口与排查见 [docs/modules/deploy/native-livekit.md](docs/modules/deploy/native-livekit.md)。

离线部署可先生成离线包：

```bash
python scripts/fetch_livekit.py --all
python scripts/build_offline_bundle.py --app-images
# 目标机：./install_offline.sh /opt/meetingPlugin
```

详见 [docs/modules/deploy/offline-bundle.md](docs/modules/deploy/offline-bundle.md)。

Windows 上 `localhost` 可能优先解析到 `::1`，而 Docker Desktop 只转发 IPv4，表现为 Redis/Postgres 连接长时间挂起。配置中后端服务地址统一写 `127.0.0.1`（`config_example.yaml` 已按此设置）。

## 虚拟背景资源

- 人像分割模型 `web/public/track-processors/models/selfie_segmenter.tflite` 入库（约 250KB）。
- wasm 运行时由 `npm run sync:track-processors` 从 `@mediapipe/tasks-vision` 复制到 `public/track-processors/<版本>/wasm`，**不入库**；`npm run dev` / `npm run build` 的 pre 钩子会自动执行。

## 字幕与纪要（STT worker）

推荐用 Docker Desktop 跑 CUDA 版 STT（LiveKit 仍是宿主原生二进制）：

```bash
docker compose --env-file deploy/dev/.env.dev \
  -f deploy/local/docker-compose.local.yml \
  -f deploy/local/docker-compose.stt-native.yml \
  --profile ai up -d --build stt-worker
```

- 镜像默认安装 cu128 版 PyTorch（RTX 50 系可用）；`stt.device=auto` 会先探测 CUDA，运行时不可用自动降级 CPU。
- GPU 不可用时改用 CPU 镜像：把 `--profile ai` 换成 `--profile ai-cpu`，服务名换成 `stt-worker-cpu`。
- 容器通过 `host.docker.internal` 连接宿主原生 LiveKit `:7880`、Redis `:56379`、Ollama `:11434`，并复用仓库 `models/` 缓存。
- 国内网络可在 `deploy/dev/.env.dev` 设置 `STT_PYTHON_BASE` / `STT_PIP_INDEX_URL` / `STT_POETRY_SOURCE_URL`，指向可用的基础镜像与 PyPI 镜像站。

本机进程方式（无 Docker GPU 时兜底）：

```bash
# 重依赖（livekit rtc / funasr / sherpa / numpy）
poetry install --extras stt
# FunASR 还需要 PyTorch；CPU 版示例，GPU 本机进程按 CUDA 版本安装
pip install torch --index-url https://download.pytorch.org/whl/cpu
# 启动 worker（控制面 :18090，同时提供 /v1/jobs、/v1/summary）
poetry run meeting stt
```

- 引擎与模型在 `config.yaml` 的 `stt` 段配置（`engine=funasr|sherpa|auto`、`device=auto|cuda:0|cpu`、`funasr_model`、`sherpa_model_dir`）；FunASR 首次使用会加载/下载模型。
- 纪要需要 Ollama：`stt.ollama_url`（默认 `http://localhost:11434`）与 `stt.summary_model`（默认 `qwen2.5:3b`）。
- 会中主持人点「字幕」：MCS 校验主持人 → 写房间 metadata → 调 worker 启停 Agent；普通成员只能本地显隐。
- 会后点「纪要」：MCS 代理 worker 读取 Redis 转写生成结构化纪要。

## 常用验证命令

```bash
poetry run pytest
poetry run ruff check .
poetry run mypy meeting
poetry run meeting config-check
poetry run meeting create-user admin your-{{password}} admin   # 管理员账号（仅 SFU 管理面）（把 your-{{password}} 换成真实口令）
poetry run meeting export-openapi          # 导出 contracts/openapi.yaml
```

前端：

```bash
cd web
npm install
npm run build
npm run dev                                # http://localhost:8010
```

> 摄像头/麦克风只在安全上下文可用：本机用 `http://localhost:8010`；使用 LAN IP 调试需在 `chrome://flags/#unsafely-treat-insecure-origin-as-secure` 放行该地址，或改用 HTTPS + wss。详见 [docs/onboarding.md](docs/onboarding.md#3-本地启动顺序windows-示例)。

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

- 新会话/新目录接手：[docs/onboarding.md](docs/onboarding.md)
- 架构总览：[docs/architecture.md](docs/architecture.md)
- 约束细则：[docs/constraints/](docs/constraints/)
- 分模块验收：[docs/modules/](docs/modules/)
- 分阶段验收：[docs/phases/](docs/phases/)
- 变更登记：[docs/changelog.md](docs/changelog.md)
- 完整索引：[docs/README.md](docs/README.md)
