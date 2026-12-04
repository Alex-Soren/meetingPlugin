# 原生 LiveKit 与混合部署

## 1. 为什么 Docker 部署会影响画质

Docker Desktop（Windows/macOS）的 UDP 端口是用户态代理转发，媒体包会多一层 NAT/拷贝，表现为：

- 首帧慢、偶发卡顿、延迟抖动
- 高码率/1080p 更容易掉层
- ICE 走 TCP 回退时延迟明显

Linux 上 Docker 可以用 `network_mode: host` 绕过用户态转发；K8s 的 LiveKit manifest 已经使用 `hostNetwork`。Windows/macOS 没有等价的 Docker 宿主网络，推荐直接跑官方原生二进制。

## 2. 项目内二进制

官方 release 的 Windows/Linux 二进制下载到：

```text
.runtime/livekit/<version>/<platform>/livekit-server[.exe]
```

`.runtime/` 已加入 `.gitignore`，不把 50MB 级二进制提交进 Git；脚本会校验官方 `checksums.txt` 并写入 `manifest.json`。

```bash
# 当前系统
python scripts/fetch_livekit.py

# 所有官方平台（Windows amd64/arm64、Linux amd64/arm64/armv7）
python scripts/fetch_livekit.py --all

# 指定版本
python scripts/fetch_livekit.py --version 1.13.11 --platform windows-amd64
```

官方 release 没有 macOS 构建；macOS 使用 Docker Desktop 或自行编译。

## 3. 混合部署拓扑

### 3.1 Windows 本机调试（推荐）

```text
Windows 宿主
  ├─ LiveKit 原生进程（:7880/:7881/:7882）
  ├─ MCS 原生进程（:18000）
  ├─ Docker Desktop：PostgreSQL(:55432) + Redis(:56379) + STT worker CUDA(:18090)
  └─ npm/Vite 前端（:8010）
```

步骤：

```bash
# 1. 只启动依赖组件，不启动 Docker 里的 livekit
docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis

# 2. 下载当前系统二进制
python scripts/fetch_livekit.py

# 3. 启动原生 LiveKit（自动生成 deploy/livekit.native.yaml）
# PowerShell
powershell -File scripts/run_livekit_native.ps1 -NodeIp 192.168.20.97
# Windows Git Bash（等价）
./scripts/run_livekit_native.sh --node-ip 192.168.20.97

# 4. STT worker 用 Docker CUDA（复用宿主原生 LiveKit/Redis/Ollama）
docker compose --env-file deploy/dev/.env.dev \
  -f deploy/local/docker-compose.local.yml \
  -f deploy/local/docker-compose.stt-native.yml \
  --profile ai up -d --build stt-worker
```

`-NodeIp` 必须是**客户端可达的宿主 LAN IP**，不能填 `127.0.0.1`（除非只允许本机客户端）。

STT 容器的网络约定：

- `config.stt-native.yaml` 把 LiveKit/Redis/Ollama/PostgreSQL 都指向 `host.docker.internal`，不依赖 compose 内的同名服务容器。
- `deploy/local/docker-compose.stt-native.yml` 声明 `nvidia` GPU reservation，并复用仓库 `models/` 作为模型缓存。
- `stt.device=auto`：容器内 CUDA 可用时走 GPU；CPU 版 torch、驱动缺失或内核不兼容时自动降级 CPU。
- Docker 拿不到 GPU 时改用 `--profile ai-cpu` 启动 `stt-worker-cpu`（CPU 镜像，同一份代码）。

### 3.2 Linux 单机

```bash
docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis
python3 scripts/fetch_livekit.py
./scripts/run_livekit_native.sh --node-ip 192.168.1.10
```

Linux 也可以继续用 Docker，但必须走宿主机网络：

```bash
# 先生成原生配置（Redis/webhook 指向宿主 127.0.0.1）
python3 scripts/render_livekit_config.py --node-ip 192.168.1.10

# 覆盖 livekit 服务为 host 网络
docker compose -f deploy/local/docker-compose.local.yml \
  -f deploy/local/docker-compose.livekit-host.yml up -d
```

`docker-compose.livekit-host.yml` 会复用 `deploy/livekit.native.yaml`，并取消端口映射。仅适用于 Linux；Windows/macOS 的 Docker Desktop host 网络不是本机网络。

### 3.3 多 SFU / 混合节点

每台 SFU 宿主跑一个原生 LiveKit，共享同一个 Redis，MCS 通过 `livekit.nodes` 配置清单调度：

```yaml
livekit:
  api_key: "devkey"
  api_secret: "******"
  nodes:
    - name: "sfu-win"
      api_url: "http://192.168.20.97:7880"
      ws_url: "ws://192.168.20.97:7880"
      metrics_url: "http://192.168.20.97:6789/metrics"
      capacity: { rooms: 200, participants: 1000, publishers: 500, tx_mbps: 2000, rx_mbps: 2000 }
    - name: "sfu-linux"
      api_url: "http://192.168.20.98:7880"
      ws_url: "ws://192.168.20.98:7880"
      metrics_url: "http://192.168.20.98:6789/metrics"
      capacity: { rooms: 200, participants: 1000, publishers: 500, tx_mbps: 2000, rx_mbps: 2000 }
```

要求：

- 每台节点 `node_ip` 互不相同且客户端可达
- 所有节点 `keys`、Redis 地址一致
- 防火墙放行 `7880/tcp`、`7881/tcp`、`7882/udp`
- 同宿主多实例时必须改 `udp_port`（MCS 对应节点 `ws_url` 和客户端端口也要一致）
- webhook 指向 MCS 的可达地址；跨机部署不要写 `127.0.0.1`

## 4. 启动脚本参数

```powershell
powershell -File scripts/run_livekit_native.ps1 `
  -NodeIp 192.168.20.97 `
  -Version 1.13.11 `
  -Redis 192.168.20.100:56379 `
  -Webhook http://192.168.20.100:18000/mcs-api/sfu/webhook `
  -UdpPort 7882
```

Linux：

```bash
./scripts/run_livekit_native.sh \
  --node-ip 192.168.20.98 \
  --redis 192.168.20.100:56379 \
  --webhook http://192.168.20.100:18000/mcs-api/sfu/webhook \
  --udp-port 7882
```

## 5. 排查

| 现象 | 优先检查 |
|---|---|
| 能入会但无画面/声音 | 防火墙 UDP 7882、`node_ip` 是否为客户端可达地址 |
| 只有 TCP 回退 | UDP 未放行或 Docker 端口未映射 |
| 画质仍抖动 | 是否仍在用 Docker Desktop 的 UDP 映射；改用原生或 Linux host 网络 |
| 多节点只有一台可用 | 各节点 Redis/keys 是否一致；MCS `nodes` 地址是否可达 |
| 本机 `localhost` 连接挂起 | 改用 `127.0.0.1`，避免优先解析到 `::1` |
