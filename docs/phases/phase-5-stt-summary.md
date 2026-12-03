# Phase 5 验收：字幕与纪要

## 目标

实时字幕（interim/final）与 AI 纪要端到端可用；MCS 为唯一控制入口。

## 验收判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| P5-01 | worker 启动 | `poetry install --extras stt && poetry run meeting stt` | 连接目标 SFU，隐藏入会 |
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

**2026-12-03 · Phase 5（依赖就绪，真实音频 E2E 已跑通）**

| 编号 | 结果 | 说明 |
|---|---|---|
| P5-01 | PASS | `poetry install --extras stt` + CPU torch 后 worker 启动于 :18090；native LiveKit 下隐藏入会成功。 |
| P5-02 | PARTIAL | 用 16k 单声道样例 WAV 发布音轨验证 interim/final 与 Redis 落库；浏览器麦克风实时链路待人工。 |
| P5-03 | PARTIAL | Redis 记录带 participant identity；双人说话人切换待人工。 |
| P5-04 | PASS | 主持人开关写房间 metadata；`RoomMetadataChanged` 同步；新成员从 JoinInfo.attributes.subtitle 初始化；接口启停均返回 200。 |
| P5-05 | PASS | 非主持人 setSubtitle 返回 403，单测覆盖。 |
| P5-06 | PASS | 样例音频在 `rtc-transcript-159469` 生成 final：`欢迎大家来体验打摩院推出的语音识别模型。`；TTL 7 天。 |
| P5-07 | PASS | worker 用 Ollama `qwen2.5:3b` 生成 title/summary/topics/decisions/action_items；MCS 代理 GET/POST 均返回映射后的 `SummaryResult`。 |
| P5-08 | PASS | final 文本完整；`finish()` 冲刷末 token 已生效。 |
| P5-09 | PARTIAL | CPU FunASR 可运行；RTF/内存峰值未量化。 |
| P5-10 | PASS | ruff/mypy 零错误、pytest 30/30；web tsc+vite build 通过。 |

**修复**：
- 字幕关闭优先落库，房间已被回收时 metadata 更新失败只告警；worker 停止失败也只告警，接口不再 500。
- 纪要生成对 worker 使用 300s 超时（Ollama 生成可能超过 15s）；读接口保持 15s。
- 本机 `localhost` 优先解析 `::1` 导致 Docker Desktop 转发的 Redis/Postgres 连接挂起，默认配置改为 `127.0.0.1`。

**结论**：字幕与纪要链路已在真实 LiveKit + FunASR + Ollama 上跑通；剩余为浏览器真人音频、双说话人、长会截断与资源量化的人工验收。
