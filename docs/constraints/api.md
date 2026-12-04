# API 契约约束

## P1. 单一来源

- 契约唯一来源是 `meeting/schemas`（Pydantic v2）。
- OpenAPI 由 FastAPI 自动生成；`poetry run meeting export-openapi` 导出到 `contracts/openapi.yaml`。
- 前端 `web/src/api` 由 OpenAPI 生成；禁止手写平行类型。

## P2. 路径与版本

- 前缀：`/mcs-api`；公开健康检查在根路径 `/health`、`/ready`。
- 域分段：`/mcs-api/room`、`/mcs-api/sfu`、`/mcs-api/auth`。
- 破坏性变更必须新端点或显式版本，不静默改语义。

## P3. 响应契约

- 统一：`MeetingResponse{code, success, msg, data}`；成功 `code=0`、`success=true`。
- 错误：HTTP 状态码 + 相同结构；`code` 与 HTTP 状态码一致。
- 业务异常只抛 `meeting/core/errors.py` 子类（Unauthorized/Forbidden/NotFound/Conflict/Unavailable）。

## P4. 鉴权

- 会控/成员/字幕/纪要端点使用 `require_room_session` + `room_actor`：Bearer 房间会话 token，房间号必须与路径/请求体一致，用户 ID 取 token subject。
- demo 例外：`GET /mcs-api/room/summaryPublic` 无需 token，但仅返回 `status=2` 的已结束会议纪要，且不提供匿名生成。
- 预约修改/取消使用 `require_host_token`：只接受 `kind=host` 的 token。
- SFU 管理面使用 `require_admin`：`role=admin` 的 JWT；webhook 按来源密钥验签，不走 JWT。
- STT worker 控制面在配置 `stt.worker_token` 后校验 `X-Worker-Token`，`/health` 保持开放。
- 主持人/成员操作在 service 层做权威校验（DB `creator_id` + token subject）。

## P5. 字段与校验

- 必填/范围/枚举在 Pydantic 模型声明，不在路由里手写校验。
- 时间统一 ISO8601 + `settings.timezone`；前端不做隐式时区转换。
- 分页统一 `PagedQuery`/`PaginatedResult`。

## P6. 文档联动

- 新增/修改端点：先 `docs/api` → 再 schemas/实现 → 再导出 OpenAPI。
- 契约变更必须登记 `docs/changelog.md`，并在 `docs/api` 标注变更。
