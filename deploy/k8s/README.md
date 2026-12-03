# meetingPlugin K8s 部署说明

## 组成

- `postgres` / `redis`：开发/演示用单副本，生产建议托管。
- `livekit`：StatefulSet + headless Service，**hostNetwork**，每节点一个 SFU；MCS 通过 `livekit-0/-1.livekit-headless` 拉取 RoomService 指标。
- `mcs`：控制面 Deployment，启动时执行 Alembic 迁移。
- `stt-worker`：字幕/纪要 worker（同镜像 `Dockerfile.stt`），模型放在 PVC `stt-models`。
- `web`：静态前端。
- `ingress`：仅代理 `/mcs-api` 与静态资源；**WebRTC 信令/媒体直连 SFU**，不经过 Ingress。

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
   kubectl apply -f deploy/k8s/ingress.yaml
   ```
4. 准备 STT 模型：把 FunASR/sherpa 模型放到 `stt-models` PVC（或改挂宿主目录），否则 worker 只能启动控制面、无法转写。
5. Prometheus 抓取：`deploy/prometheus.yml`（headless DNS 抓取 `livekit` pod 的 `:6789/metrics`）。

## 要点与限制

- **LiveKit 媒体**：`hostNetwork` 下 UDP 7882 直接监听节点；云上需安全组放行 7880/tcp、7881/tcp、7882/udp。
- **多副本 SFU**：MCS 的 `livekit.nodes` 目前是配置清单（`livekit-0/-1`）。扩副本时要同步增加节点配置，或后续接入 headless DNS 自动发现。
- **STT GPU**：`Dockerfile.stt` 是 CPU 版；GPU 需换 CUDA 基础镜像并安装对应 torch，再打开 `stt-worker.yaml` 的 `nvidia.com/gpu`。
- **Ingress**：不代理 `/rtc`；客户端使用 MCS 返回的 `sfu_ws_url` 直连 SFU。
