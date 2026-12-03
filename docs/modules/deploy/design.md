# Deploy 部署模块设计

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
| mcs | 自构建 | 18000（容器内 8000） | profile `app`，可选 |
| web | 自构建 | 19000 | profile `app`，可选 |

## 3. LiveKit 网络（关键）

- 单 UDP mux：`rtc.udp_port: 7882`，只映射一个 UDP；不设 port_range。
- `rtc.node_ip` 必须设为客户端可达的宿主 IP（Docker NAT 下尤其重要）。
- Windows Docker Desktop 用 published ports；Linux 可用 host 网络。
- 多 SFU：每台不同宿主 UDP 端口 + 各自 node_ip。

## 4. 配置

- 组件口令：`deploy/dev/.env.dev`（由 example 复制，不入库）。
- 应用配置：根目录 `config.yaml`（由 example 复制，不入库）。
- 运行时：Docker `restart: unless-stopped` 保持常驻。

## 5. 反向代理

`deploy/nginx.conf`：`/mcs-api/` → MCS；`/rtc` → LiveKit（保留 Upgrade）；`/` → 静态资源。

## 6. K8s（阶段 6）

Helm chart：MCS/STT Deployment、LiveKit StatefulSet（headless Service 供发现）、Postgres/Redis 可用托管或 chart、HPA。
