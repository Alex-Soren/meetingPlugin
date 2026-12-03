# 编码约束（Python / 前端）

## C1. Python 基线

- Python **3.13**；`requires-python = ">=3.13,<4.0"`。
- 全量类型标注（函数参数/返回值/模块变量）；mypy `strict`，零错误。
- 依赖管理只用 **Poetry**：`poetry add/remove`，锁文件随提交；不用 pip 装业务依赖。

## C2. 异步纪律

- async 路径不得混入阻塞调用（文件大 IO、推理、同步 HTTP）。
- STT 推理在 worker 进程；确需在 API 进程做 CPU 小事时用 `asyncio.to_thread`。
- DB 用 `AsyncSession`；不要在事件循环里用同步驱动（迁移除外，Alembic 用 `url_sync`）。

## C3. 分层

```
api/（薄：参数校验 + 编排） → services/（业务） → db/（持久化）
schemas/（字段契约，无业务）
core/（redis/security/errors）
```

- api 不直连 db（需要会话时显式 `Depends` 注入）。
- service 不依赖 FastAPI 请求对象。
- 业务异常统一 `meeting/core/errors.py` 子类。

## C4. Pydantic / SQLAlchemy

- Pydantic v2：`model_validate`、`Field(default_factory=...)`；对外模型放 `schemas/`。
- SQLAlchemy 2.x：`Mapped[...]` + `mapped_column(...)`；模型继承 `Base` + `TimestampMixin`。
- 表结构变更必须走 Alembic 迁移（可回滚），不手改历史迁移。

## C5. 质量门禁

```bash
poetry run ruff check .     # 零错误（line-length 120, E/F/I/UP）
poetry run ruff format --check .
poetry run mypy meeting     # strict 零错误
poetry run pytest           # 全绿
```

pre-commit 已配置 ruff + mypy；提交前必须通过。

## C6. 命名与文案

- 代码标识符英文；注释/文档/提交信息中文。
- API 字段 snake_case；与 OpenAPI/前端保持一致。
- 禁止在源码/配置模板写真实密钥（见 security.md）。

## C7. 前端

- TypeScript `strict`；构建 `tsc --noEmit && vite build` 通过。
- 只从 `web/src/api`（生成的 client）调 MCS；业务封装放 `web/src/sdk`。
- 官方 livekit-client 直接用；不 fork、不打补丁。
