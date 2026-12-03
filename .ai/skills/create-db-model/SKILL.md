---
name: create-db-model
description: "按 meetingPlugin 约定创建或修改 SQLAlchemy 模型，并补齐 Alembic 迁移、模型导出与最小验证。用于新增表、字段、约束、索引或关系。触发词：建表、加字段、改模型、写迁移。"
argument-hint: "说明模型名、目标表、关键字段、是否新增迁移、是否需索引/软删"
---

# Skill: 创建数据库模型

## 目标

一致地落地模型与迁移：

- 模型位于 `meeting/db/models/<domain>.py`
- 迁移位于 `meeting/db/migrations/versions/`
- 更新 `meeting/db/models/__init__.py` 导出
- 具备最小可执行验证

## 先判断改动类型

1. 新增独立表：新模型文件 + 新 migration + `__init__.py` 导出。
2. 扩展现有表：原模型增量修改 + 对应 migration。
3. 仅补索引/约束：仍需要 migration。
4. 审计/时间戳：复用 `TimestampMixin`，不手写重复列。

## 必须遵守的规则

- SQLAlchemy 2.x 声明式：`Mapped[...]` + `mapped_column(...)`。
- 继承 `Base` + `TimestampMixin`（`meeting/db/base.py`）。
- 表名、索引、唯一约束显式命名。
- 一房一 SFU：会议表直接 `sfu_id` 字段，不建多对多映射表。
- 迁移必须可回滚（`downgrade()` 完整）。
- 不手改已上线的历史迁移；修正走新迁移。

## 标准步骤

1. 修改/新增模型。
2. 更新 `models/__init__.py`。
3. 生成迁移骨架：`poetry run alembic -c meeting/db/alembic.ini revision -m "<message>"`，再补全 `upgrade/downgrade`。
4. 升级：`poetry run alembic -c meeting/db/alembic.ini upgrade head`。
5. 验证：`poetry run pytest`（含模型/迁移相关用例）、`ruff check .`、`mypy meeting`。

## 完成标准

- 迁移可 upgrade→downgrade→upgrade 往返；模型导出完整；门禁全绿。
