# STT 验收

## 判定规则

同 MCS：自动项执行并记录；未到期判据标注阶段；FAIL/BLOCKED 即未通过；MANUAL 需列出。

## 阶段 1 判据（框架）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| S1 | 控制面导入不依赖重依赖 | `poetry run python -c "import meeting.main"`（默认安装） | 成功，不拉 funasr/torch |
| S2 | worker 入口可启动 | `poetry run meeting stt` | 输出占位信息并退出 0 |
| S3 | 引擎懒加载报错清晰 | `poetry run python -c "from meeting.stt.engines import FunASRSession; FunASRSession()"` | 未装 stt 组时提示 `poetry install --with stt` |
| S4 | stt 配置项可读 | `poetry run meeting config-check` | 输出 engine 值 |

## 阶段 5 判据（实现）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| S5 | FunASR 可用与性能 | `poetry install --with stt` 后跑离线样例 | CER 可接受；单路 RTF < 0.2 |
| S6 | 实时字幕到达 | 浏览器入会说话 | `TranscriptionReceived` 收到 interim/final，延迟 < 2s |
| S7 | 转写落库 | 会后查 Redis | `rtc-transcript-<room>` 含 final 文本与时间戳 |
| S8 | 纪要结构 | 调 summary | 返回主题/要点/待办等结构化 JSON |
| S9 | 末句完整 | 说完整句后静音 | final 包含最后一个字（无截断） |
| S10 | closeRoom 收尾 | 会议结束瞬间 | 最后一句尽量落 sink，不丢关键内容 |

## 未覆盖需人工

- 真实远场/多人/口音识别质量。
- 多人共用一支麦克风的归属（按 participant，不拆分说话人）。
- GPU 显存峰值与多路并发稳定性。

## 交付记录

（由 acceptance-check 在验收时追加。）
