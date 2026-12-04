# meetingPlugin 架构总览

## 1. 目标与边界

基于**官方 LiveKit（零 fork）**的纯会议系统：

- **做**：会议生命周期、主持人权威、成员/聊天/举手/屏幕共享、设备检测、虚拟背景、实时字幕、AI 纪要；Web / 移动 H5 / 桌面壳三端一套代码。
- **不做**：跨区域级联、集中监控、拉流/录制、跨系统互联。

## 2. 架构图

```
Web / 移动H5 / 桌面壳（同一 React + 官方 livekit-client + 业务薄封装）
        │
        ▼
   ┌─────────┐
   │  网关    │ nginx：/mcs-api  /rtc(ws)  /
   └────┬────┘
        │
   ┌────┴──────────────┐
   ▼                   ▼
┌────────────┐   ┌────────────────────┐
│ MCS        │   │ 官方 livekit-server │
│ FastAPI    │   │ × N（SFU 池）        │
└────┬───────┘   └─────────┬──────────┘
     │ RoomService/Token   │ 官方 webhook
     │ 拉 Prometheus 指标   │
     ▼                     ▼
┌──────────┐        ┌────────────┐
│PostgreSQL│        │   Redis    │
└──────────┘        └─────┬──────┘
                          │
              ┌───────────┴───────────┐
              ▼                       ▼
       ┌─────────────┐         ┌──────────────┐
       │ STT worker  │         │ Ollama       │
       │（同库双入口）│         │（AI 纪要）    │
       └─────────────┘         └──────────────┘
```

## 3. 组件与官方依赖（零 fork）

| 组件 | 实现 | 官方依赖 |
|---|---|---|
| 媒体面 | 官方 livekit-server 镜像 × N | 版本锁定，不 vendored、不手改 |
| 控制面 MCS | Python 3.13 + FastAPI + SQLAlchemy 2.x | livekit-api（RoomService/token/WebhookReceiver） |
| STT worker | 同库独立进程 | livekit（rtc）/ funasr / sherpa-onnx / Ollama |
| 前端 | React + Vite | livekit-client、@livekit/track-processors |
| 桌面壳 | Tauri（阶段 6） | — |
| 存储 | PostgreSQL 16 + Redis 7 | 官方镜像 |
| 部署 | Docker Compose / K8s | 官方镜像 + 自构建 mcs/web |

## 4. 一房一 SFU 池化调度

- **一台 SFU 节点承载多个房间**（1:N）；"一房一 SFU" 指一个房间的媒体**不跨节点**，不是独占服务器。
- **选点**：MCS 在新房间首次入会时，从在线池按负载打分选一台（`meeting/services/scheduler.py`）。
  - `balanced`：取最闲；`concentrated`：取最满（填满一台再开下一台，便于低峰 drain）。
- **指标**：MCS 拉各 SFU 官方 Prometheus（`livekit_*`）+ `RoomService.ListRooms`，自算负载；SFU 侧零自研。
- **发现**：单机 compose / K8s 目前都用 `livekit.nodes` 配置清单；K8s 地址用 headless Service DNS，节点列表仍由配置维护。
- **弹性**：容量不足时新房间直接返回 503，不再回退超卖节点；扩容需增加节点并更新 `livekit.nodes`，缩容先 drain。当前未内置自动扩缩容。
- **故障**：节点挂 → 该节点房间断 → 客户端重连 → MCS 重分配健康节点 → 换节点重入。
- **容量约束**：单房间人数上限 = 单节点安全水位；超大房（阶段 4）可独占节点。

## 5. 契约单一源

`meeting/schemas/` 的 Pydantic v2 模型是唯一契约源：

```
schemas ──FastAPI──▶ /openapi.json ──meeting export-openapi──▶ contracts/openapi.yaml
                                                              │
                                                              └─openapi-typescript─▶ web/src/api/
```

- 改字段只动 `schemas` 一处；前后端与 STT 全对齐。
- 禁止手写平行 TS 类型或第二份契约。
- 统一响应 `MeetingResponse{code,success,msg,data}`。

## 6. 双入口（同库进程隔离）

- `meeting.main:app`：MCS 控制面（uvicorn）。
- `meeting.worker`：STT worker（`poetry run meeting stt` 或 `meeting-worker`）。
- 同库共享 config/redis/schemas；镜像同一份，compose 两个 service 不同 command。
- 好处：MCS 重启不断字幕、STT 可独立扩容；重依赖只在 worker 侧（可选组 `stt`）。

## 7. 三端前端

- 一套 React + Vite：Web 直接用；移动 H5 响应式（阶段 6 补触摸布局）；桌面 Tauri 壳复用同一构建。
- 官方 `livekit-client` 不 fork；业务薄封装在 `web/src/sdk/`（MCS REST、store、字幕去重、设备切换）。
- 字幕走官方 `TranscriptionReceived`，房间级字幕开关走 `RoomMetadataChanged`，聊天走 DataStream，成员状态走 attributes，控制走原生 RPC。

## 8. 存储

| 位置 | 内容 |
|---|---|
| PostgreSQL | meeting（含 sfu_id）/ sfu_node / summary / user；Alembic 版本化迁移 |
| Redis | 转写流 `rtc-transcript-<room>`、纪要缓存；SFU 负载在 MCS 进程内 registry 维护，不落 Redis |

## 9. 部署

- 单机：`docker compose -f deploy/local/docker-compose.local.yml up -d`；Docker `restart` 替代看门狗。
- LiveKit：单 UDP mux `udp_port: 7882` + `node_ip` 设为客户端可达宿主 IP。
- 多机：K8s 原生清单（`deploy/k8s/`）：LiveKit hostNetwork + Ingress `/rtc`，MCS/STT/Web Deployment；生产可替换为托管数据库与 HPA。

## 10. 阶段路线

P1 框架（本阶段）→ P2 会议核心 → P3 会议功能 → P4 SFU 池调度 → P5 字幕+纪要 → P6 三端+运维。每阶段按 `docs/phases/phase-N.md` 验收。

## 11. 风险

- Windows 无官方 hwstats CPU 指标：SFU 跑 Linux/Docker 取全指标，或降级用成员/发布数 + net/mem。
- 拉模型要求 MCS→SFU 网络可达；跨 NAT 用薄 sidecar。
- 单房间容量天花板是产品约束，不为超大房拖回级联。
- 故障换节点重入需要客户端业务状态恢复能力（阶段 4 验收）。
