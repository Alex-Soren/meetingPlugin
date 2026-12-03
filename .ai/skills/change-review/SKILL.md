---
name: change-review
description: "检查工作区未提交改动或指定 commit 的改动，分析逻辑边界与完整性，按高/中/低优先级分组输出中文审查报告。用于审查改动范围、契约/分层、回归与配置遗漏。触发词：检查改动、审查 diff、review 提交、改动边界。"
argument-hint: "留空审查工作区，或指定 commit/范围"
---

# Skill: 改动审查

## 目标

只读审查，不修改工作区；按严重度给出可执行结论。

## 标准流程

### 0. 工具约束
- 优先本地 `git` CLI；只读命令；不提交、不改文件。

### 1. 确定范围
- 默认 `git status` + `git diff`；指定 commit 用 `git show`。

### 2. 收集改动清单
- 逐文件列出改动性质（新增/修改/删除）与所属层（api/services/db/schemas/web/deploy/docs）。

### 3. 逻辑边界检查（高优先级）
- **契约破坏**：改动是否让 `meeting/schemas` 与 `docs/api`/`contracts/openapi.yaml` 漂移。
- **分层越界**：api 直连 db、service 依赖 web、db 层写业务。
- **官方依赖**：是否 vendored/手改 livekit 官方源码（应零 fork，版本锁定）。
- **配置三处联动**：新增配置是否同步 `config_example.yaml`、`meeting/config.py`、`docs/constraints`。
- **密钥入库**：真实口令/密钥是否进了受控文件（config.yaml/.env 应被忽略）。
- **迁移安全**：Alembic 迁移是否可回滚、是否手改历史迁移。
- **阶段验收**：改动是否越过当前阶段门禁。

### 4. 完整性检查（中优先级）
- 是否有测试/验证命令声明；`ruff`/`mypy` 是否被新增忽略项规避。
- `docs/api`、`docs/modules`、`docs/changelog.md` 是否联动。
- 前端改动是否同步 `contracts/openapi.yaml` 与生成的 TS client。
- 错误处理：业务异常是否走 `meeting/core/errors.py`。

### 5. 报告格式
- 分 **高 / 中 / 低** 三组，组内连续编号；每条定位 `文件:行号`。
- 高：契约破坏/分层越界/密钥泄露/迁移不可回滚/官方树被改。
- 中：缺测试、文档未联动、changelog 未登记。
- 低：命名、注释、格式。

### 6. 结论
- 二值结论：**通过 / 需修复**；需修复时列出最小修复清单。

## 完成标准

- 覆盖全部改动文件；高/中/低分组且可定位；给出明确结论。
