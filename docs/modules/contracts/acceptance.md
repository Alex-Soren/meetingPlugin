# 契约验收

## 阶段 1 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| C1 | 导出成功 | `poetry run meeting export-openapi` | 生成 `contracts/openapi.yaml`，含 info/paths/components |
| C2 | 路径完整 | 检查 openapi.yaml | 含 `/health`、`/mcs-api/room/*`、`/mcs-api/sfu/*`、`/mcs-api/room/setSubtitle` |
| C3 | 响应模型一致 | 检查 openapi.yaml | 端点响应引用 `MeetingResponse[...]` 结构 |
| C4 | TS 生成链 | `npx openapi-typescript contracts/openapi.yaml -o web/src/api/schema.d.ts` | 生成成功，类型含 RoomInfo/JoinInfo 等 |
| C5 | 改动可传播 | 给 `RoomInfo` 加一个字段 → 重新导出/生成 | openapi 与 TS 类型同时出现新字段 |
| C6 | 无平行类型 | 检查 `web/src` | 除生成物外无手写 MCS DTO 类型 |

## 阶段 2 判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| C7 | 生成脚本 | `meeting export-openapi && cd web && npx openapi-typescript ../contracts/openapi.yaml -o src/api/schema.d.ts` | 一条链完成导出+生成（当前无 npm 包装脚本） |
| C8 | 破坏性变更流程 | 评审一次契约变更 | docs/api、changelog、前端生成物同步更新 |

## 未覆盖需人工

- 生成物差异评审（字段语义是否正确，而非仅类型存在）。

## 交付记录

**2026-12-03 · 阶段 2**：C1–C5 通过（OpenAPI 导出、openapi-typescript 7.13.0 生成、字段传播复验；`JoinInfo.is_host` 与 `WebhookResult` 已同步到 TS）。C6 保持人工评审（无手写平行 DTO）。
