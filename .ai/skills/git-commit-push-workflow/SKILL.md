---
name: git-commit-push-workflow
description: "整理当前改动并生成中文提交信息，执行 commit 与 push。用于提交代码、按类型生成提交前缀、检查冲突，也用于处理 pre-commit 钩子阻断。触发词：提交、commit、推送、push。"
argument-hint: "说明提交范围或直接要求提交/推送"
---

# Skill: 提交与推送

## 目标

把改动整理为可追溯的中文提交；重大变更同步登记 changelog；推送前检查冲突。

## 标准流程

### 0. 工具约束
- 优先本地 `git` CLI；不默认 `--no-verify`。

### 1. 冲突与状态预检
- `git status`、`git diff --stat`；有未解决冲突即停并提示人工处理。
- 确认在预期分支；在默认分支上先建分支（除非用户明确要求直接提交）。

### 2. 提交类型判定
`feat > fix > refactor > test > docs > chore`（取最高优先级）；scope 用模块名（mcs/stt/web/contracts/deploy）。

### 3. 提交信息
- 标题：`<type>(<scope>): <中文动宾短句>`（12–30 字）。
- 正文：说明动机、关键改动、验证命令与结果。

### 4. 执行提交
- `git add` 指定文件（避免误加 config.yaml/.env/链接）。
- 运行仓库钩子；钩子自动改写则复核后重新 add。
- pre-commit 失败：修复后重跑，不绕过。

### 4.1 变更登记（提交前置）
- 重大变更（新模块、契约变更、阶段交付、迁移）必须在 `docs/changelog.md` 顶部登记：
  `## YYYY-MM-DD · 主题` + 提交/更新/新特性/遗留/验收五段（提交哈希可提交后回填）。

### 5. 推送
- 仅在用户明确要求时 push；先 `git pull --rebase`（若配置了远端）。
- 不 force push，除非用户明确授权。

## 完成标准

- 提交信息符合类型/中文规范；changelog 已登记；工作区干净；推送状态如实报告。
