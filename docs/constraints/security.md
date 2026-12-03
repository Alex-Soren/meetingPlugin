# 安全约束

## S1. 密钥与配置

- **入库**：`config_example.yaml`、`deploy/dev/.env.dev.example` 只放示例/占位。
- **不入库**：`config.yaml`、`.env`、`.env.*`（`.gitignore` 已排除）；真实口令/密钥只存在于本机或密钥管理系统。
- 本地开发默认值（devkey/devsecret/网络地址）仅限本机，生产必须替换。
- 日志不得打印口令、JWT、SFU secret。

## S2. 鉴权与授权

- MCS 对外受保护端点用 Bearer JWT；角色 `admin/host/member`。
- 会议主持人权威：创建者 ID 匹配 + 房间内 `isHost` attributes；服务端做兜底推举。
- 入会 token 由 MCS 用 SFU api_key/secret 签发；**不把全局密钥下发给客户端或 STT**。

## S3. SFU token 权限

- 普通成员：`room_join` + `can_publish` + `can_subscribe`。
- STT agent：`room_join` + `can_subscribe`，`can_publish=false`，`hidden=true`。
- 只给必需能力，不给 `room_admin` 等管理权限。

## S4. webhook

- SFU webhook 必须验签（官方 WebhookReceiver + 对应节点 api_key/secret）。
- 按来源节点定位密钥；验签失败直接 401，不落业务。

## S5. 数据传输

- 生产走 HTTPS/WSS；媒体由 WebRTC 自带加密。
- 反向代理保留 `Upgrade` 头供 LiveKit 信令 WebSocket。

## S6. 审计与登记

- 主持人转交、会议结束、纪要生成等关键操作记结构化日志（不含敏感值）。
- 安全相关变更登记 `docs/changelog.md`。
