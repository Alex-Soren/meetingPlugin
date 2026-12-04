# 部署验收

## 阶段 1 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| D1 | compose 语法 | `docker compose -f deploy/local/docker-compose.local.yml config` | 校验通过 |
| D2 | 组件健康 | `docker compose ... up -d` 后 `docker compose ps` | postgres/redis 健康；livekit 容器 running |
| D3 | LiveKit 端口 | `curl -s localhost:7880`（或 ws 握手） | 信令端口可达 |
| D4 | UDP 配置 | 检查 `deploy/livekit.yaml` | 有 `udp_port: 7882` 与 `node_ip` 说明 |
| D5 | 密钥不入库 | `git status` / 检查 .gitignore | config.yaml、.env* 未被跟踪 |
| D6 | 重启策略 | 检查 compose | 各服务 `restart: unless-stopped` |

## 阶段 2 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| D7 | 应用镜像 | `docker compose --profile app up -d --build` | mcs 跑迁移、/health 200；web 经 nginx 反代 API/信令 |
| D8 | 反向代理 | 经 nginx 访问 /mcs-api 与 /rtc | API 正常；ws 可升级 |
| D8b | STT 服务 | `--profile ai up -d --build` | worker /health 200；MCS 带 worker token 可调 /v1/jobs |

## 阶段 6 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| D9 | K8s 清单 | `kubectl apply -f deploy/k8s/` | Pod 就绪；SFU headless DNS 可被发现；Ingress `/rtc` 可升级 |
| D10 | 弹性 | 扩容/缩容演练 | 当前未实现 HPA；容量不足返回 503，缩容需先 drain |

## 未覆盖需人工

- 跨主机网络/防火墙策略。
- Windows Docker Desktop 下真实客户端媒体连通性（需人工用浏览器验证）。

## 交付记录

**2026-12-03 · 阶段 2**：D1–D6 通过（compose 校验、postgres/redis/livekit 健康、UDP mux + node_ip 说明、密钥不入库、restart 策略）。D7 应用镜像未构建（profile `app`）；D8 反代待 阶段 6。

**2026-12-04 · compose/K8s 信令与鉴权补全**

- compose `app` profile 补齐 Alembic 迁移、数据库/Redis/LiveKit/worker token 环境变量；web 镜像内置 nginx 代理 `/mcs-api`、`/rtc`；新增 `stt-worker`（`ai` profile）。
- K8s 增加 `livekit` ClusterIP Service + Ingress `/rtc`、`public_ws_url`、CPU STT、模型可写 PVC、Ollama 清单、worker token Secret。
- `.dockerignore` 避免把 host `node_modules`/`.venv`/密钥打进镜像。
- 已验证 `docker compose config` 通过；应用镜像未在本机完整构建，K8s 未在真实集群 apply，均标记待人工。
- 离线包脚本增加危险输出目录保护与镜像架构说明。

**2026-12-04 · 原生 LiveKit 与混合部署**

- `scripts/fetch_livekit.py` 从官方 release 下载并校验 Windows amd64/arm64、Linux amd64/arm64/armv7 二进制到 `.runtime/livekit`（不入库）；本地已下载全部平台并校验通过。
- `scripts/run_livekit_native.ps1` / `.sh` 自动定位项目内二进制、生成 `deploy/livekit.native.yaml` 并启动；Linux 支持 `--node-ip/--redis/--webhook/--udp-port`。
- 新增 `deploy/local/docker-compose.livekit-host.yml`：Linux 用 `network_mode: host` 绕过 Docker 用户态 UDP；`docker compose config` 校验通过。
- 新增 `docs/modules/deploy/native-livekit.md`：Windows/Linux/多 SFU 混合部署、端口、防火墙、排查。
- 画质结论：Windows 使用项目内原生二进制；Linux/K8s 走 hostNetwork/host 网络；macOS 无官方二进制，仍用 Docker Desktop 或自行编译。
