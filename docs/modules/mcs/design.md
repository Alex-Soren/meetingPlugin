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
| 2 | `POST /mcs-api/room/fastRoom` | 建房（选号 + 选点 + CreateRoom） |
| 2 | `POST /mcs-api/room/joinRoom` | 入会（密码/主持人校验 + 签 token） |
| 2 | `POST /mcs-api/room/closeRoom` | 结束会议 |
| 2 | `GET /mcs-api/room/roomInfo` | 房间查询 |
| 2 | `GET /mcs-api/room/members` | 在线成员（过滤 hidden/Agent，服务端视角） |
| 2 | `POST /mcs-api/auth/token` | 用户 JWT |
| 4 | `POST /mcs-api/sfu/register`、`/heartbeat`、`GET /sfu/nodes` | 节点注册/心跳/列表 |
| 4 | `POST /mcs-api/sfu/webhook` | LiveKit 事件（验签） |
| 5 | `POST /mcs-api/room/setSubtitle` | 字幕开关（房间 metadata） |
| 5 | `POST/GET /mcs-api/room/summary` | 纪要生成/查询 |

## 4. 房间生命周期（阶段 2）

1. 建房：选号（号码池）→ `scheduler.select_node` 选一台 → 官方 `RoomService.CreateRoom` → 落库（status=1，sfu_id）。
2. 入会：校验密码/`allow_join_before_host`/主持人 → `build_join_token` → 返回 `JoinInfo`。
3. 结束：`DeleteRoom` → status=2 → 后台停字幕 job 并立即触发纪要（无转写时忽略 404）。
4. 恢复：MCS 启动后对账 `status=1` 记录与 SFU `ListRooms`；房间已不存在则置为已结束。

## 5. SFU 池调度（阶段 1 骨架 / 阶段 4 完整）

- `node_load`：优先 `limit_load`，否则取 cpu/net/mem/load 最大值。
- `select_node`：`balanced` 取最闲、`concentrated` 取最满（填满再开）。
- 阶段 4 增加：容量上限过滤、预估人数装箱、大房独占、drain、故障重分配。

## 6. 节点发现与指标（阶段 4）

- 发现：compose 配置清单 / K8s headless DNS / 启动自注册。
- 指标：MCS 周期拉官方 Prometheus `livekit_*` + `RoomService.ListRooms`，换算负载。
- 注册表：Redis `rtc-sfu-<id>` + `rtc-sfu-ids`；掉线超时置 offline。

## 7. webhook（阶段 2 起）

- 官方 livekit webhook → MCS；按来源节点 api_key/secret 验签。
- 事件：`participant_left` 触发主持人转交；`room_finished` 清理；其余按需。
- 巡检降为 fallback，不作为主路径。

## 8. 存储

| 表 | 内容 |
|---|---|
| meeting | 号/名/密码/人数/metadata/status/creator_id/**sfu_id**/预约与实起止 |
| sfu_node | 节点静态信息与容量（动态负载在 Redis） |
| summary | 纪要（需要历史查询时） |
| user | 用户名/口令哈希/角色 |

## 9. 依赖

- `livekit-api`：RoomService、AccessToken、WebhookReceiver。
- PostgreSQL（SQLAlchemy async + Alembic）、Redis（redis.asyncio）。
