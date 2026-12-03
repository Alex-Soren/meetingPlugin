---
name: write-api-docs
description: "编写或维护 meetingPlugin 的 API 接口文档。用于新增、修改、删除 MCS 端点时先更新 docs/api，也支持从 docs/prompt 下的开发 Prompt 提炼已确认契约。触发词：写接口文档、补 API 文档、契约变更、接口说明。"
argument-hint: "提供模块与端点，或 docs/prompt 下的开发 Prompt 路径"
---

# Skill: 编写 API 文档

## 目标

在写代码之前，把 MCS 端点的**已确认契约**沉淀到 `docs/api/`，作为实现与验收的输入。

## 必须遵守的规则

- **契约单一源**：字段/类型以 `meeting/schemas` 的 Pydantic 模型为准；文档与 schemas 冲突时先澄清，不擅自偏离。
- **先文档后代码**：任何新增/修改端点，先更新 `docs/api`，再改 router/service。
- 端点小节只写：**用途、请求/响应字段与约束、权限、错误语义、业务规则**；不写实现步骤。
- 只提炼已确认结论；未确认项先向用户确认，不留 TODO。
- 冲突优先级：用户最新输入 > Prompt 已确认结论 > 现有 API 文档 > 代码现状。

## 文档路径

`docs/api/<domain>.md`（如 `mcs.md`、`stt-agent.md`），按域组织；新增文件登记到 `docs/README.md` 索引。

## 标准步骤

1. 确认范围：列出本次涉及端点与所属域。
2. 找或建文档：`docs/api/<domain>.md` 不存在则新建。
3. 先更新文档主体：用途 → 字段/约束 → 权限 → 错误 → 业务规则。
4. 核对 schemas 映射：逐字段对齐 `meeting/schemas/<domain>.py`，标注差异并先修正契约。
5. 再实现代码（配合 `create-api-endpoint`）。

## 文档骨架

```markdown
# <域> 接口

## 通用约定
- Base：/mcs-api；响应：{code,success,msg,data}；鉴权：Bearer JWT（公开端点除外）

## <动作> <端点>
- 用途：
- 权限：
- 请求字段：
  | 字段 | 类型 | 必填 | 约束 |
- 响应字段：
- 错误：
```

## 完成标准

- 文档字段与 schemas 完全一致；无未确认项；`docs/README.md` 已登记。
- 涉及契约变更的，已在 `docs/changelog.md` 登记。
