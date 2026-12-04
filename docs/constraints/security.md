# 安全约束

## S1. 密钥与配置

- **入库**：`config_example.yaml`、`deploy/dev/.env.dev.example` 只放示例/占位。
- **不入库**：`config.yaml`、`.env`、`.env.*`（`.gitignore` 已排除）；真实口令/密钥只存在于本机或密钥管理系统。
- 开发环境未配置 `security.jwt_secret` 时会生成 `.meeting-dev-jwt-secret` 并复用，保证 MCS 重启后已保存的 host token 仍有效；该文件已 gitignore。生产必须用 `MEETING_JWT_SECRET`，不会生成文件。
- 本地开发默认值（devkey/devsecret/网络地址）仅限本机，生产必须替换。
- 日志不得打印口令、JWT、SFU secret。

## S2. 鉴权与授权

- MCS 受保护端点分三类凭证：
  - **房间会话 token**（`kind=session`）：入会后调用会控/成员/字幕/纪要接口，Bearer 传递；服务端以 token 里的 `sub/room` 为权威，不信任请求体里的 `user_id`。
  - **host token**（`kind=host`）：创建/预约时下发给创建者，用于主持人重新入会、修改/取消预约；普通会话 token 不能冒充。
  - **管理员 JWT**（`role=admin`）：仅用于 SFU 注册/心跳/节点列表/drain 等管理面。
- 主持人权威：以 DB `creator_id` 为准；创建者入会必须同时持有 host token。会中操作再校验会话 token 的 subject。
- **demo 例外**：`GET /mcs-api/room/summaryPublic` 对 `status=2` 的已结束会议公开只读，便于首页展示历史纪要；房间号可枚举，生产必须改为 host/成员鉴权或分享链接。公开接口不提供匿名生成，避免被刷 Ollama。
- 房间会话 token 默认 12 小时、host token 默认 30 天；密钥生产必须通过 `MEETING_JWT_SECRET` 注入，多 MCS 实例共用。
- STT worker 控制面在跨机部署时必须设置 `stt.worker_token`，MCS 用 `X-Worker-Token` 调用；默认只监听 `127.0.0.1`。
- 入会 token 由 MCS 用 SFU api_key/secret 签发；**不把全局密钥下发给客户端或 STT**。

## S3. SFU token 权限

- 普通成员：`room_join` + `can_publish` + `can_subscribe`。
- STT agent：`room_join` + `can_subscribe`，`can_publish=false`，`hidden=true`、`agent=true`，可发布数据/转写。
- 只给必需能力，不给 `room_admin` 等管理权限；LiveKit token 只负责建连，会议权限由 MCS 判定。
- LiveKit token 默认 1 小时 TTL；房间必须由 MCS 创建，`room.auto_create=false` 防止旧 token 重建幽灵房。

## S4. webhook

- SFU webhook 必须验签（官方 WebhookReceiver + 对应节点 api_key/secret）。
- 按来源节点定位密钥；验签失败直接 401，不落业务。

## S5. 数据传输

- 生产走 HTTPS/WSS；媒体由 WebRTC 自带加密。
- 反向代理保留 `Upgrade` 头供 LiveKit 信令 WebSocket。

## S6. 审计与登记

- 主持人转交、会议结束、纪要生成等关键操作记结构化日志（不含敏感值）。
- 安全相关变更登记 `docs/changelog.md`。
