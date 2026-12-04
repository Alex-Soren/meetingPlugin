# meetingPlugin K8s 部署说明

## 组成

- `postgres` / `redis`：开发/演示用单副本，生产建议托管。
- `livekit`：StatefulSet + headless Service，**hostNetwork**，每节点一个 SFU；MCS 通过 `livekit-0/-1.livekit-headless` 拉取 RoomService 指标。
- `mcs`：控制面 Deployment，启动时执行 Alembic 迁移。
- `stt-worker`：字幕/纪要 worker（同镜像 `Dockerfile.stt`），模型缓存放 PVC `stt-models`，CPU 版；GPU 需换镜像。
- `ollama`：可选纪要模型服务；未部署时字幕可用，纪要返回 503。
- `web`：静态前端 + 容器内 nginx，代理 `/mcs-api`、`/rtc`。
- `ingress`：代理 `/mcs-api`、`/rtc` 与静态资源；`/rtc` 进入 `livekit` ClusterIP Service，由多节点共用 Redis 做内部路由，媒体仍直连 SFU。

## 步骤

1. 构建镜像：
   ```bash
   docker build -t meeting-plugin/mcs:latest .
   docker build -t meeting-plugin/stt:latest -f Dockerfile.stt .
   docker build -t meeting-plugin/web:latest web/
   ```
2. 创建命名空间与密钥：
   ```bash
   kubectl apply -f deploy/k8s/namespace.yaml
   cp deploy/k8s/secrets.example.yaml deploy/k8s/secrets.yaml   # 替换 CHANGE_ME
   kubectl apply -f deploy/k8s/secrets.yaml
   ```
3. 基础组件：
   ```bash
   kubectl apply -f deploy/k8s/postgres.yaml -f deploy/k8s/redis.yaml
   kubectl apply -f deploy/k8s/livekit.yaml
   kubectl apply -f deploy/k8s/mcs.yaml -f deploy/k8s/stt-worker.yaml -f deploy/k8s/web.yaml
   # 可选：纪要模型
   kubectl apply -f deploy/k8s/ollama.yaml
   kubectl -n meeting-plugin exec deploy/ollama -- ollama pull qwen2.5:3b
   kubectl apply -f deploy/k8s/ingress.yaml
   ```
4. 准备 STT 模型：PVC `stt-models` 首次会从 ModelScope/HF 下载；离线集群需提前把模型复制进 PVC，或把模型打进镜像。
5. Prometheus 抓取：`deploy/prometheus.yml`（headless DNS 抓取 `livekit` pod 的 `:6789/metrics`）。

## 要点与限制

- **LiveKit 信令**：`livekit.nodes[].public_ws_url` 填 Ingress 域名（不带 `/rtc`）；未配 TLS 用 `ws://`，启用 TLS 后改 `wss://`。Ingress 把 `/rtc` 转到 `livekit` Service，多节点依赖 Redis 内部路由。
- **LiveKit 媒体**：`hostNetwork` 下 UDP 7882 直接监听节点；云上需安全组放行 7880/tcp、7881/tcp、7882/udp。
- **多副本 SFU**：MCS 的 `livekit.nodes` 目前是配置清单（`livekit-0/-1`）。扩副本时要同步增加节点配置，或后续接入 headless DNS 自动发现。
- **STT GPU**：默认 `Dockerfile.stt` 是 CPU 版；GPU 需换 CUDA 基础镜像并安装对应 torch，再打开 `stt-worker.yaml` 的 `nvidia.com/gpu`，并把 `stt.device` 改为 `cuda:0`。
- **鉴权**：`meeting-secret` 必须包含 `jwt-secret` 与 `stt-worker-token`；MCS 与 worker 使用同一个 worker token。
- **Ingress WebSocket**：已配置 86400s 读写超时；`/rtc` 必须保留 `Upgrade` 头。
