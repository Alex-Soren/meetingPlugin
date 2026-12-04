# 契约模块设计

## 1. 定位

契约是前后端与 STT 的**单一事实源**，避免三份手维护类型漂移。

## 2. 链路

```
meeting/schemas（Pydantic v2）
      │ FastAPI 自动
      ▼
/openapi.json
      │ meeting export-openapi
      ▼
contracts/openapi.yaml（入库，供评审与生成）
      │ openapi-typescript
      ▼
web/src/api/（生成的 TS client，入库）
```

## 3. 规则

- schemas 是唯一源；openapi.yaml 与 web/src/api 都是**生成物**，不手改。
- 统一响应 `MeetingResponse{code,success,msg,data}` 写进所有端点。
- 字段命名 snake_case；时间 ISO8601 + 时区。
- 分页 `PagedQuery`/`PaginatedResult`。
- 破坏性变更：新端点或显式版本；同步 docs/api 与 changelog。

## 4. 生成命令

```bash
poetry run meeting export-openapi
cd web && npx openapi-typescript ../contracts/openapi.yaml -o src/api/schema.d.ts
```

（当前未在 `web/package.json` 封装 `generate:api`，以这两条命令为准；后续可加 npm 脚本。）

## 5. 当前覆盖

阶段 1 已覆盖：health、room（fastRoom/joinRoom/closeRoom/roomInfo）、sfu（register/heartbeat/nodes）、subtitle、summary、auth。
