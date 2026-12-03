# Phase 1 验收：工程框架搭建

## 目标

在 `meetingPlugin/` 交付可运行的项目框架、AI 技能、约束文档与验收体系；本阶段验收通过后方可进入 Phase 2。

## 范围

- 项目脚手架（Poetry / config / meeting 包 / deploy / web 骨架）
- AI 技能（7 个）+ 同步脚本
- 约束文档（CLAUDE.md / constraints）
- 分模块与分阶段验收文档
- 运行验证：依赖安装、配置校验、compose 组件、迁移、MCS 启动、契约链、前端构建、质量门禁

## 验收判据

| 编号 | 判据 | 验证命令 | 预期 |
|---|---|---|---|
| P1-01 | 仓库结构完整 | `find meetingPlugin -type d` | 含 meeting/{api,schemas,services,db,core,stt}、deploy、web、docs、.ai/skills |
| P1-02 | 依赖安装 | `poetry install` | 成功（Python 3.13）；生成 poetry.lock |
| P1-03 | 配置校验 | `cp config_example.yaml config.yaml && poetry run meeting config-check` | 输出 `config ok` |
| P1-04 | compose 校验 | `docker compose -f deploy/local/docker-compose.local.yml config` | 退出 0 |
| P1-05 | 组件健康 | `docker compose ... up -d` 后 `docker compose ps` | postgres/redis healthy；livekit running |
| P1-06 | 初始迁移 | `poetry run alembic -c meeting/db/alembic.ini upgrade head` | 建表 meeting/sfu_node/summary/user |
| P1-07 | MCS 启动 | `poetry run uvicorn meeting.main:app --port 18000` | `/health` 200；`/docs` 可访问；`/openapi.json` 可取 |
| P1-08 | CLI 可用 | `poetry run meeting --help` | 列出 config-check/export-openapi/migrate/run/stt/sync-skills |
| P1-09 | 契约链 | `poetry run meeting export-openapi` + `npx openapi-typescript contracts/openapi.yaml -o web/src/api/schema.d.ts` | 生成成功；改一个 schema 字段后重新生成，TS 类型同步 |
| P1-10 | 前端构建 | `cd web && npm install && npm run build` | 构建通过，产出 dist/ |
| P1-11 | 质量门禁 | `ruff check .`、`mypy meeting`、`pytest` | 全部零错误/全绿 |
| P1-12 | pre-commit | `pre-commit install` | 钩子安装成功；`pre-commit run --all-files` 通过 |
| P1-13 | AI 技能 | `bash scripts/sync_agent_skills.sh` | .zcode/.claude/.opencode/skills 指向 .ai/skills |
| P1-14 | 文档齐全 | 检查 docs/ | constraints 4 份、modules 5 模块 design+acceptance、phases 6 份、README 索引、changelog 首条 |
| P1-15 | 判据可执行 | 本文件逐条命令 | 每条均有命令与预期，acceptance-check 可执行 |

## 回归纪律

- 本阶段为框架，无业务回归；但 P1-07/09/10/11 必须每条实跑。
- 环境不具备时（如无 PostgreSQL），P1-05/06 标记 BLOCKED 并说明，不得伪造通过。

## 未覆盖需人工

- Windows 本机 Python/conda 路径与 tms 环境差异。
- Docker Desktop 在 Windows 下的 UDP 真实连通性（Phase 2 用浏览器验收）。

## 交付记录

**日期**：2026-12-03
**环境**：Windows 10.0.26200；Python 3.13.17（winget 安装）；Poetry 2.5.2；Node 24.18.0 / npm 11.16.0；**Docker Desktop 4.101.0（desktop-linux，Compose v5.8.1）**；LiveKit v1.13.11 官方镜像。

| 编号 | 结果 | 证据 |
|---|---|---|
| P1-01 | PASS | 44 目录、117 个暂存文件；meeting/{api,schemas,services,db,core,stt}、deploy、web、docs、.ai/skills 齐全 |
| P1-02 | PASS | `poetry install` 成功；`poetry.lock` 生成；in-project `.venv` |
| P1-03 | PASS | `config ok: env=dev timezone=Asia/Shanghai db=localhost:55432/meeting`；`livekit nodes=1 engine=funasr` |
| P1-04 | PASS | `docker compose config` exit=0 |
| P1-05 | PASS | postgres healthy（宿主 55432，避让既有 5432）、redis healthy（56379）、livekit Up（7880-7882）；`curl 7880`=200 |
| P1-06 | PASS | `alembic upgrade head` 成功；表 meeting/sfu_node/summary/user + alembic_version |
| P1-07 | PASS | `/health` 200 `{status:ok,service:mcs,version:0.1.0}`；`/docs` 200；`/openapi.json` 正常 |
| P1-08 | PASS | `meeting --help` 列出 config-check/export-openapi/migrate/run/stt/sync-skills/print-config |
| P1-09 | PASS | OpenAPI 导出 + openapi-typescript 7.13.0 生成；字段传播测试：加 `trace_id` 后 openapi=1/ts=1，回退后 0/0 |
| P1-10 | PASS | `npm install` 85 包；`npm run build` 成功（dist；index js 143.45 kB / gzip 46.26 kB） |
| P1-11 | PASS | ruff `All checks passed`；mypy 44 files no issues；pytest 14 passed |
| P1-12 | PASS | `pre-commit install`；`run --all-files` 三项全 Passed |
| P1-13 | PASS | `.zcode/.claude/.opencode/skills` Junction → `.ai/skills` |
| P1-14 | PASS | constraints 4 份、modules 5×2、phases 6 份、README 索引、changelog 首条 |
| P1-15 | PASS | 本文件判据均带命令与预期，已逐条执行 |

**结论**：Phase 1 验收通过（15/15 PASS）。

**环境备注**：
- Windows 侧原无 Python/Docker CLI；已安装 Python 3.13.17 + Poetry 2.5.2；容器运行在 **Windows Docker Desktop（desktop-linux）**。
- 宿主端口避让：postgres 55432、redis 56379（5432/6379 被既有容器占用）、MCS 18000（8000 被既有服务占用）；LiveKit 7880/7881/tcp、7882/udp。
- WSL 原生 docker 中的 meetingPlugin 容器已清理并迁移至 Docker Desktop；仅保留用户既有的 postgres/redis/postgres-mcp。
- LiveKit 媒体 UDP 的真实客户端连通性留待 Phase 2 浏览器验收。
