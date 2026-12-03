# Deploy 验收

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
| D7 | 应用镜像 | `docker compose --profile app up -d` | mcs/web 起来，mcs /health 200 |
| D8 | 反向代理 | 经 nginx 访问 /mcs-api 与 /rtc | API 正常；ws 可升级 |

## 阶段 6 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| D9 | K8s 部署 | Helm install | Pod 就绪；SFU headless DNS 可被发现 |
| D10 | 弹性 | 扩容/缩容演练 | HPA 扩；drain 缩不中断会议 |

## 未覆盖需人工

- 跨主机网络/防火墙策略。
- Windows Docker Desktop 下真实客户端媒体连通性（需人工用浏览器验证）。

## 交付记录

**2026-12-03 · Phase 2**：D1–D6 PASS（compose 校验、postgres/redis/livekit 健康、UDP mux + node_ip 说明、密钥不入库、restart 策略）。D7 应用镜像未构建（profile `app`）；D8 反代待 Phase 6。
