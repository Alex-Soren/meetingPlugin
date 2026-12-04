# CLAUDE.md

本文件是本仓库 AI 编码代理的唯一约束源；AGENTS.md 仅为指针。

## 1. 项目概述

meetingPlugin 是基于**官方 LiveKit（零 fork）**的纯会议系统：单 MCS 控制面 + 多 SFU 池化调度 + 实时字幕 + AI 纪要。控制面 Python 3.13 / FastAPI；字幕纪要同库双入口（`meeting.main:app` 与 `meeting.worker`）；前端 React 三端一套。

## 2. 架构地图

| 目录 | 说明 |
|---|---|
| `meeting/main.py` | FastAPI app（路由注册、/health、OpenAPI） |
| `meeting/cli.py` | Typer CLI：run / migrate / stt / export-openapi / config-check / sync-skills |
| `meeting/config.py` | Pydantic 模型 + YAML 加载 + 环境变量覆盖（非 pydantic-settings） |
| `meeting/schemas/` | **契约单一源**（Pydantic v2），FastAPI 由此自动生成 OpenAPI |
| `meeting/api/` | 路由层（薄）：参数校验 + 调 services；鉴权依赖在 `deps.py` |
| `meeting/services/` | 业务层：room / scheduler(池调度) / registry / livekit / stt_control |
| `meeting/db/` | SQLAlchemy 2.x models + session + Alembic（`meeting/db/alembic.ini`） |
| `meeting/core/` | redis / security(房间 token/JWT) / errors |
| `meeting/stt/` | 字幕引擎与 worker（重依赖在可选组 `stt`） |
| `meeting/worker.py` | STT worker 入口（双入口②） |
| `deploy/` | compose（local/dev）、livekit.yaml、nginx.conf、K8s 清单 |
| `contracts/` | 由 schemas 导出的 OpenAPI（前端 client 生成源） |
| `web/` | React 三端 + src-tauri |
| `docs/` | onboarding / architecture / constraints / modules / phases / prompt / changelog |

## 3. 常用命令

```bash
poetry install                 # 控制面依赖；--extras stt 启用字幕重依赖
poetry run alembic -c meeting/db/alembic.ini upgrade head
poetry run uvicorn meeting.main:app --reload --port 18000
poetry run meeting config-check
poetry run meeting export-openapi
poetry run meeting stt         # STT worker（需 --extras stt）
poetry run pytest
poetry run ruff check .
poetry run mypy meeting
docker compose -f deploy/local/docker-compose.local.yml config
cd web && npm install && npm run build
```

## 4. 关键约束（新会话必读）

1. **Poetry 锁文件纪律**：增删依赖必须用 `poetry add` / `poetry remove`，提交同步更新 `poetry.lock`；不手改锁文件、不用 pip 直接装业务依赖。
2. **官方依赖零 fork**：livekit-server / livekit-api / livekit-client / track-processors 一律版本锁定使用；本仓只写业务代码，不 vendored、不手改第三方源码。
3. **契约单一源**：`meeting/schemas` 的 Pydantic 模型是唯一契约源。OpenAPI 由 FastAPI 导出到 `contracts/openapi.yaml`，前端类型由它生成；**禁止手写平行的 TS 类型或第二份契约**。
4. **配置占位纪律**：`config_example.yaml` 只放示例/占位；含真实密钥的 `config.yaml`、`.env*` 不入库。新增配置项必须同步：config_example、config.py 模型、docs/constraints 说明。
5. **分层纪律**：`api` 只做参数校验与编排，业务规则落 `services`，持久化落 `db`；schema 只描述字段契约，不写业务逻辑。禁止跨层直连（api→db 例外需显式注入）。
6. **异步纪律**：async 路径不得混入阻塞调用；STT 推理等 CPU/GPU 活必须走 worker 进程或 `asyncio.to_thread`，严禁卡事件循环。
7. **提交与登记**：中文提交信息（`<type>(<scope>): <中文动宾短句>`）；重大变更必须在 `docs/changelog.md` 顶部登记（提交技能 4.2 与 change-review 会核对）。
8. **阶段验收**：每个阶段按 `docs/phases/phase-N.md` 的判据验收；`acceptance-check` 技能逐条执行并出通过/未达标报告。未过判据不得进入下一阶段。

## 5. AI 技能

实体在 `.ai/skills/`，`.zcode/.claude/.opencode/skills` 由 `scripts/sync_agent_skills.sh` 建 Junction（Windows 免管理员）/软链。改动技能内容实时生效；新增 agent 端时改脚本 `AGENTS` 数组并重跑。

| 技能 | 用途 |
|---|---|
| `product-requirement-to-prompt` | PRD/截图 → `docs/prompt/<module>/<topic>.prompt.md` |
| `write-api-docs` | 先文档后代码，提炼契约进 `docs/api`（我仓用 schemas+OpenAPI 承载） |
| `create-api-endpoint` | 按 docs/api 创建 FastAPI 端点（schema/service/router/测试） |
| `create-db-model` | 创建 SQLAlchemy 模型 + Alembic 迁移 + 导出 |
| `change-review` | 审查改动边界/契约/完整性，出高/中/低报告 |
| `git-commit-push-workflow` | 中文提交 + changelog 登记 + 推送 |
| `acceptance-check` | 按模块/阶段验收文档逐条执行判据并出报告 |

协作链：需求 → prompt → api/schemas 先行 → 实现 → review → 登记提交 → 阶段验收。

## 6. 配置体系

- 单一入口 `config.yaml`（由 `config_example.yaml` 复制）；`MEETING_CONFIG` 可指定路径。
- 环境变量覆盖敏感/部署项：`MEETING_DATABASE_URL`、`MEETING_REDIS_URL`、`MEETING_LIVEKIT_API_KEY`、`MEETING_LIVEKIT_API_SECRET`、`MEETING_JWT_SECRET`、`MEETING_STT_WORKER_TOKEN`、`MEETING_LIVEKIT_PUBLIC_WS_URL`。
- 本地进程用根目录 `config.yaml`；compose 应用栈用 `deploy/dev/config.docker.yaml` + `deploy/dev/.env.dev`（或 `--env-file`）注入数据库/Redis/LiveKit/worker token。
- dev 未设置 JWT 密钥时生成并复用 `.meeting-dev-jwt-secret`（已 gitignore）；生产必须用 `MEETING_JWT_SECRET`。
- 配置模型在 `meeting/config.py`，新增字段必须同步模板与约束文档。

## 7. 回归门禁

每个阶段提交前至少：

```bash
poetry run ruff check .        # 零错误
poetry run mypy meeting        # 零错误
poetry run pytest              # 全绿
cd web && npm run build        # 前端构建通过
```

涉及接口契约变更时额外跑 `poetry run meeting export-openapi` 并核对 `contracts/openapi.yaml` 差异；涉及前端时跑生成链同步 TS 类型。

## 8. 部署要点

- 单机：`docker compose -f deploy/local/docker-compose.local.yml up -d`；Docker `restart: always` 替代看门狗。
- LiveKit 媒体：启用单 UDP mux `rtc.udp_port: 7882`；**必须设置 `rtc.node_ip` 为客户端可达的宿主 IP**，否则 Docker NAT 下媒体不通。
- Windows 下 Docker Desktop 用 published ports（`7880/tcp`、`7881/tcp`、`7882/udp`）；Linux 用 host 网络。
- MCS 拉各 SFU 官方 Prometheus 指标（`livekit_*`）做池调度；SFU 侧零自研。

## 9. 文档

`docs/README.md` 为索引（想做什么 → 看什么）。`docs/constraints/` 是硬约束；`docs/modules/<m>/acceptance.md` 是模块验收；`docs/phases/phase-N.md` 是阶段验收。文档增删属于大改动，须登记 changelog。

项目自有文档一律使用中文（README、CLAUDE、docs/**/*.md）；代码、命令、路径、协议字段和技术缩写保留原文。验收状态统一使用“通过 / 部分通过 / 待人工 / 阻塞 / 未通过”，不得只写 PASS/MANUAL/PARTIAL。第三方引用资料（如 apple-design HIG 原文）可保留英文并注明来源。详见 `docs/constraints/documentation.md`。
