# 部署模块设计

## 1. 定位

采用声明式编排：一个 compose + 一个 .env + 一份 livekit 模板 + nginx。

## 2. 本地组件

`deploy/local/docker-compose.local.yml`：

| 服务 | 镜像 | 端口 | 说明 |
|---|---|---|---|
| postgres | postgres:16-alpine | 5432 | healthcheck |
| redis | redis:7-alpine | 6379 | AOF + healthcheck |
| livekit | livekit/livekit-server:v1.13.11 | 7880/tcp、7881/tcp、7882/udp | 官方镜像 |
| ollama | ollama/ollama | 11434 | profile `ai`，可选 |
| mcs | 自构建 | 18000（容器内 8000） | profile `app`，启动前跑 Alembic |
| web | 自构建（nginx） | 19000 | profile `app`，代理 `/mcs-api`、`/rtc` |
| stt-worker | 自构建 `Dockerfile.stt` | 18090 | profile `ai`，worker token 鉴权 |

## 3. LiveKit 网络（关键）

- 单 UDP mux：`rtc.udp_port: 7882`，只映射一个 UDP；不设 port_range。
- `rtc.node_ip` 必须设为客户端可达的宿主 IP（Docker NAT 下尤其重要）。
- Windows Docker Desktop 用 published ports；Linux 可用 host 网络。
- 多 SFU：每台不同宿主 UDP 端口 + 各自 node_ip。

## 4. 配置

- 组件口令：`deploy/dev/.env.dev`（由 example 复制，不入库）；compose 应用栈读取 `LIVEKIT_API_SECRET`、`MEETING_JWT_SECRET`、`STT_WORKER_TOKEN`、`MEETING_PUBLIC_WS_URL`。
- 应用配置：本地进程用根目录 `config.yaml`；容器用 `deploy/dev/config.docker.yaml`（服务名代替 localhost，密钥由环境变量注入）。
- `MEETING_LIVEKIT_PUBLIC_WS_URL` 会覆盖所有节点的 `public_ws_url`；容器内信令入口默认 `ws://localhost:19000`，局域网改宿主 IP，生产改 `wss://域名`。
- 运行时：Docker `restart: unless-stopped` 保持常驻。

## 5. 反向代理

`web/nginx.conf`（容器内置）与 `deploy/nginx.conf`（裸机参考）：`/mcs-api/` → MCS；`/rtc` → LiveKit（保留 Upgrade）；`/` → 静态资源。Ingress/反向代理必须放行 WebSocket。

## 6. K8s（阶段 6）

`deploy/k8s/` 提供原生清单：MCS/STT/Web Deployment、LiveKit StatefulSet（hostNetwork + headless Service 供 MCS 发现）、ClusterIP 信令 Service + Ingress `/rtc`、Postgres/Redis、可选 Ollama。`public_ws_url` 使用 Ingress 域名；多 SFU 共用 Redis。STT 模型与 Ollama 模型使用 PVC，HPA/托管数据库留给生产环境。

## 7. 本机原生 LiveKit（开发调试）

Docker Desktop 的 UDP 走用户态转发，媒体画质/延迟不如原生进程。本机调试推荐：

- `python scripts/fetch_livekit.py` 下载当前系统官方二进制到项目 `.runtime/livekit/<version>/<platform>/`；`--all` 可下载 Windows/Linux 全部官方平台（macOS 无官方二进制）。
- Windows 运行 `scripts/run_livekit_native.ps1`，Linux 运行 `scripts/run_livekit_native.sh`；自动检测/接收 LAN IP，生成 `deploy/livekit.native.yaml`。
- `deploy/livekit.native.yaml` 含本机 IP，已在 `.gitignore` 排除；compose 仍是部署默认。

## 8. 混合部署

- Windows/macOS：LiveKit 原生 + PostgreSQL/Redis Docker；原因是 Docker Desktop 无宿主 UDP 网络。
- Linux：LiveKit 原生，或使用 `deploy/local/docker-compose.livekit-host.yml` 让容器走 `network_mode: host`。
- 多 SFU：每台宿主一个原生进程，共享 Redis/keys，MCS 用 `livekit.nodes` 清单；每台 node_ip、UDP 端口和 webhook 地址必须可达。
- K8s：LiveKit 已用 `hostNetwork`，媒体路径与原生部署等价。

完整命令、端口、排查见 [native-livekit.md](native-livekit.md)。

## 9. 离线部署

`scripts/build_offline_bundle.py` 把源码、LiveKit 全平台二进制、Docker 镜像（`docker save`）和安装器打成一个目录；目标机用 `install_offline.sh` / `install_offline.ps1` 校验并导入，无需外网。详见 [offline-bundle.md](offline-bundle.md)。
