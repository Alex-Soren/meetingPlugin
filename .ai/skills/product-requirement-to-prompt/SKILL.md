---
name: product-requirement-to-prompt
description: "根据 PRD、需求文档、截图或补充说明，生成或增量更新 docs/prompt 下的开发 Prompt。用于需求转开发任务、字段与流程调整、范围变更。触发词：需求转 Prompt、写开发任务、PRD 落地。"
argument-hint: "提供 PRD/截图/模块与需求说明"
---

# Skill: 需求转开发 Prompt

## 目标

把需求整理成可直接执行的开发 Prompt，写入 `docs/prompt/<module>/<topic>.prompt.md`，驱动后续 `write-api-docs` → `create-api-endpoint` → 实现 → 验收。

## 固定规则

- 一个主题一个 Prompt 文件；增量更新同一文件，不另起平行文档。
- 只写**可执行信息**：锚点、契约、变更范围、实现顺序、最小验证、风险。
- 不写来源性表述（"根据 PRD 第 3 页"），不留待确认项（先问清）。
- 增量更新时写清"新增/修改/删除/冲突"四类变更。

## 简化流程

1. 识别模块与主题 → 确定文件路径。
2. 找最接近的现有模块作锚点，避免大范围探索。
3. 按 8 章模板整理（见 `assets/prompt-template.prompt.md`）。
4. 自动检查：字段/约束是否完整、权限与异常是否覆盖、是否与现有契约冲突。
5. 写入或增量更新；同步 `docs/README.md` 索引。

## 最小检查

- 资源对象与字段齐全；字段约束与状态规则明确。
- 权限、按钮/动作、页面交互明确。
- 成功路径与异常路径都有。
- 实现顺序固定：docs/api → schemas → service → router → 测试 → 导出契约。

## 完成标准

- Prompt 可直接交给 `create-api-endpoint`/`create-db-model` 执行；无未决项。
