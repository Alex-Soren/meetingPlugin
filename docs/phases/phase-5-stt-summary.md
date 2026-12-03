# Phase 5 验收：字幕与纪要

## 目标

实时字幕（interim/final）与 AI 纪要端到端可用；MCS 为唯一控制入口。

## 验收判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| P5-01 | worker 启动 | `poetry install --with stt && poetry run meeting stt` | 连接目标 SFU，隐藏入会 |
| P5-02 | 实时字幕 | 浏览器说话 | 字幕条显示 interim→final，延迟 < 2s |
| P5-03 | 说话人 | 两人先后说话 | 字幕标注正确 speaker |
| P5-04 | 房间级开关 | 主持人开启；新成员入会 | 新成员同步显示字幕开；成员可本地显隐 |
| P5-05 | 权限 | 普通成员调 setSubtitle | 403 |
| P5-06 | 转写落库 | 会后查 Redis | `rtc-transcript-<room>` 有 final 文本 |
| P5-07 | 纪要 | 会后调 summary | 结构化纪要返回；可查询 |
| P5-08 | 末句完整 | 说完整句后静音 | final 不丢最后一个字 |
| P5-09 | 资源 | 观察 GPU/内存 | 单路 RTF < 0.2；显存/内存符合预期 |
| P5-10 | 门禁 | 质量门禁 + 前端构建 | 全绿 |

## 回归纪律

- 字幕去重：final 后无同说话人重复 interim。
- 真实音频走查至少一轮；已知限制（多人共用麦克风）显式记录。

## 未覆盖需人工

- 真实远场/多人/口音识别质量。
- 长会纪要截断策略效果。

## 交付记录

**2026-12-03 · Phase 5（代码交付，运行时待安装依赖）**

| 编号 | 结果 | 说明 |
|---|---|---|
| P5-01 | BLOCKED | worker 代码就绪（`meeting stt`，控制面 :18090），但本机未安装 `stt` 依赖，未实际启动 |
| P5-02 | 待运行 | `TranscriptionReceived` 字幕条、interim/final 去重、说话人昵称已实现 |
| P5-03 | 待运行 | 按 participant identity 标注说话人 |
| P5-04 | 待运行 | 主持人开关写房间 metadata；成员经 `RoomMetadataChanged` 同步；新成员从 JoinInfo.attributes.subtitle 初始化 |
| P5-05 | PASS | 主持人校验单测通过（非主持人 setSubtitle 403） |
| P5-06 | 待运行 | final 写 Redis Stream `rtc-transcript-<room>`（TTL 7 天） |
| P5-07 | 待运行 | 纪要 worker：读 Redis → Ollama → `rtc-summary-<room>`；MCS 代理生成/读取 |
| P5-08 | 待运行 | FunASR `finish()` 冲刷末 token 已移植 |
| P5-09 | 待运行 | 资源/RTF 未在新项目实测 |
| P5-10 | PASS | ruff/mypy 零错误、pytest 23/23；web tsc+vite build 通过 |

**结论**：字幕/纪要代码链路已交付；需执行 `poetry install --with stt`、准备 FunASR 模型与 Ollama 后做真实音频验收。
