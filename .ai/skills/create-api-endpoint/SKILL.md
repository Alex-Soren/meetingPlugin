---
name: create-api-endpoint
description: "根据已确认的 docs/api 文档创建并集成 FastAPI 端点，补齐 schema、service、router 与测试。用于新增资源 API 或扩展既有端点。触发词：新增接口、创建端点、实现 API。"
argument-hint: "提供 docs/api 文档路径，或描述模块/资源/动作"
---

# Skill: 创建 API 端点

## 目标

按 `docs/api` 契约，分层落地：字段与约束 → schema，业务规则 → service，路由与依赖 → router，行为 → tests。

## 前置步骤

必须先有对应的 `docs/api` 文档（用 `write-api-docs` 生成或更新）。

## 必须遵守的实现规则

- 契约来源是 `docs/api` + `meeting/schemas`；代码不得擅自偏离。
- 分层：`api/` 只做参数校验与编排；业务在 `services/`；持久化在 `db/`。禁止 api 直连 db（需显式注入会话）。
- 每个 router 都要在 `meeting/main.py` 的 `create_app()` 中 `include_router`。
- 统一响应：`MeetingResponse[T]`；成功默认 `code=0`。
- 业务异常抛 `meeting/core/errors.py` 的子类；不自定义临时响应结构。
- 列表/分页使用 `PagedQuery` / `PaginatedResult`。
- 受保护端点使用 `require_caps(...)` 依赖。
- 写操作使用请求级 `AsyncSession`；提交/回滚在 service 内完成。
- 日期时间统一 `datetime` + 时区配置（`settings.timezone`），不在 API 层手写转换。

## 标准步骤

1. 读 `docs/api` 文档，确认字段、权限、错误语义。
2. schema：在 `meeting/schemas/<domain>.py` 定义/修改 Pydantic 模型。
3. service：在 `meeting/services/<domain>.py` 实现业务，调 `db` 与官方 SDK。
4. router：在 `meeting/api/<domain>.py` 定义端点，`response_model` 用 `MeetingResponse[...]`。
5. 注册：`meeting/main.py` include_router。
6. 测试：`tests/` 补端点用例（成功/参数错误/权限/未实现占位）。
7. 导出契约：`poetry run meeting export-openapi`，核对 `contracts/openapi.yaml`。
8. 门禁：`ruff check .`、`mypy meeting`、`pytest`。

## 完成标准

- 端点行为与 docs/api 一致；OpenAPI 已导出；测试覆盖关键路径；三道门禁全绿。
