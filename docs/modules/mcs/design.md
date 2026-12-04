# MCS 控制面设计

## 1. 定位

MCS 是会议控制面的**唯一入口**：房间生命周期、入会 token、主持人权威、房间元数据、字幕/纪要控制、SFU 池调度与 webhook 消费。浏览器与 STT 不直接操作 SFU 管理面。

## 2. 分层

```
meeting/api/       薄路由：参数校验 + 编排
meeting/services/  业务：room / scheduler / registry / livekit / stt_control
meeting/db/        SQLAlchemy 模型 + Alembic
meeting/schemas/   Pydantic 契约（OpenAPI 单一源）
meeting/core/      redis / security / errors
```

## 3. 端点（按阶段）

| 阶段 | 端点 | 说明 |
|---|---|---|
| 1 | `GET /health`、`GET /ready` | 健康检查 |
| 1 | `GET /openapi.json`、`/docs` | 契约与 Swagger |
| 2 | `POST /mcs-api/room/fastRoom` | 建房（选号 + 选点 + CreateRoom），返回 session/host token |
| 2 | `POST /mcs-api/room/joinRoom` | 入会（密码/主持人校验 + 签 token）；创建者需带 host token |
| 2 | `POST /mcs-api/room/closeRoom` | 结束会议（房间会话 token） |
| 2 | `GET /mcs-api/room/roomInfo` | 房间查询（公开发现） |
| 2 | `GET /mcs-api/room/members` | 在线成员（房间会话 token） |
| 2 | `POST /mcs-api/auth/token` | 用户 JWT（SFU 管理面） |
| 4 | `POST /mcs-api/sfu/register`、`/heartbeat`、`GET /sfu/nodes` | 节点注册/心跳/列表（admin JWT） |
| 4 | `POST /mcs-api/sfu/webhook` | LiveKit 事件（验签） |
| 5 | `POST /mcs-api/room/setSubtitle` | 字幕开关（主持人 + 房间会话 token） |
| 5 | `POST/GET /mcs-api/room/summary` | 纪要生成/查询（房间会话 token） |
| 5 | `GET /mcs-api/room/summaryByHost` | host token 查询/生成（可选的主持人历史入口） |
| 5 | `GET /mcs-api/room/summaryPublic` | demo：已结束会议（status=2）公开只读，无匿名生成 |

## 4. 鉴权模型

| 凭证 | 签发时机 | 用途 | TTL |
|---|---|---|---|
| 房间会话 token | `fastRoom` / `joinRoom` | 会控、成员、字幕、纪要；Bearer 传递 | `security.session_ttl_seconds`（默认 12h） |
| host token | `fastRoom` / `scheduleRoom` | 创建者以主持人身份入会、修改/取消预约、首页历史纪要 | `security.host_token_ttl_seconds`（默认 30d） |
| admin JWT | `/mcs-api/auth/token`（角色 admin） | SFU 注册/心跳/节点/drain | `security.jwt_ttl_seconds` |
| worker token | 配置 `stt.worker_token` | MCS → STT worker 控制面 | 静态密钥 |

- 会控接口不再信任请求体 `user_id`，统一由 `room_actor` 从会话 token 取 subject。
- `joinRoom` 只在 `user_id == creator_id` 时要求 host token；普通成员无需凭证。
- `POST /room/refreshHostToken`：当前主持人可用会话 token 换发 host token，覆盖主持权转交后的重入会场景。
- LiveKit token 不携带 `room_admin`，默认 1h；`room.auto_create=false`。

## 5. 房间生命周期（阶段 2）

1. 建房：选号（号码池）→ 按全局/房间人数上限调用 `scheduler.select_node` → 官方 `RoomService.CreateRoom` → 落库（status=1，sfu_id）→ 返回 session/host token。
2. 入会：校验密码/主持人 token/`allow_join_before_host` → 必要时创建房间 → `build_join_token` → 返回 `JoinInfo`。
3. 结束：`DeleteRoom` → status=2 → 后台停字幕 job 并立即触发纪要（无转写时忽略 404）；重复关会返回 `closed=false`。
4. 恢复：MCS 启动后对账 `status=1` 记录与 SFU `ListRooms`；房间已不存在则置为已结束。

## 6. SFU 池调度（阶段 1 骨架 / 阶段 4 完整）

- `node_load`：优先 `limit_load`，否则取 cpu/net/mem/load 最大值。
- `select_node`：先过滤在线/未 drain/房间数/剩余成员容量；没有满足容量的节点返回 `None`，不回退超卖。
- `balanced` 取最闲、`concentrated` 取最满（填满再开）。

## 7. 节点发现与指标（阶段 4）

- 发现：`config.yaml` 的 `livekit.nodes` 清单；K8s 地址用 headless Service DNS，节点列表仍由配置维护。
- 指标：MCS 周期拉官方 Prometheus `livekit_*` + `RoomService.ListRooms`，换算负载。
- 注册表：`NodeRegistry` 进程内保存在线/负载/drain 状态，周期刷新；不做 Redis 注册表或启动自注册。

## 8. webhook（阶段 2 起）

- 官方 livekit webhook → MCS；按来源节点 api_key/secret 验签。
- 事件：`participant_left` 触发主持人转交；`room_finished` 清理；其余按需。
- 巡检降为 fallback，不作为主路径。

## 9. 存储

| 表 | 内容 |
|---|---|
| meeting | 号/名/密码/人数/metadata/status/creator_id/**sfu_id**/预约与实起止 |
| sfu_node | 节点静态信息与容量（当前调度主要读配置 + 进程内 registry） |
| summary | 纪要（需要历史查询时） |
| user | 用户名/口令哈希/角色 |

## 10. 依赖

- `livekit-api`：RoomService、AccessToken、WebhookReceiver。
- PostgreSQL（SQLAlchemy async + Alembic）、Redis（redis.asyncio）。
