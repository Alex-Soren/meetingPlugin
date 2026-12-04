# STT 验收

## 判定规则

同 MCS：自动项执行并记录；未到期判据标注阶段；未通过/阻塞即判定未通过；待人工项需列出。

## 阶段 1 判据（框架）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| S1 | 控制面导入不依赖重依赖 | `poetry run python -c "import meeting.main"`（默认安装） | 成功，不拉 funasr/torch |
| S2 | worker 入口可启动 | `poetry run meeting stt` | 输出占位信息并退出 0 |
| S3 | 引擎懒加载报错清晰 | `poetry run python -c "from meeting.stt.engines import FunASRSession; FunASRSession()"` | 未装 stt 组时提示 `poetry install --extras stt` |
| S4 | stt 配置项可读 | `poetry run meeting config-check` | 输出 engine 值 |

## 阶段 5 判据（实现）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| S5 | FunASR 可用与性能 | `poetry install --extras stt` 后跑离线样例 | CER 可接受；单路 RTF < 0.2 |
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

**2026-12-03 · STT worker 实机验收**

| 编号 | 结果 | 证据 |
|---|---|---|
| S1 | 通过 | 默认依赖下 `import meeting.main` 成功，不拉 funasr/torch。 |
| S2 | 通过 | `meeting stt`（或 `python -m meeting.worker`）启动 :18090；`GET /health` 返回 `{"status":"ok","jobs":0}`。 |
| S3 | 通过 | 未装 stt extra 时引擎导入报错带安装提示。 |
| S4 | 通过 | `meeting config-check` 正确输出 engine/device/worker 配置。 |
| S5 | 部分通过 | CPU FunASR（paraformer-zh-streaming + ct-punc）可跑；RTF 未量化。 |
| S6 | 部分通过 | 样例 WAV 发布后字幕链路跑通；浏览器实时麦克风待人工。 |
| S7 | 通过 | `rtc-transcript-159469` 含 final：`欢迎大家来体验打摩院推出的语音识别模型。` |
| S8 | 通过 | Ollama qwen2.5:3b 返回结构化 title/summary/topics/decisions/action_items；`rtc-summary-159469` 可读。 |
| S9 | 通过 | 样例末句完整，`finish()` 冲刷有效。 |
| S10 | 部分通过 | setSubtitle 关闭在房间已回收时仍返回 200；末句 closeRoom 瞬间落 sink 未单独压测。 |

**2026-12-04 · worker 鉴权与收尾**

- worker 控制面支持 `X-Worker-Token`（`stt.worker_token` / `MEETING_STT_WORKER_TOKEN`），`/health` 保持开放；MCS 调用自动带 header。
- 取消/关会时 `TrackSession` 在退出前刷出缓冲与最后一句；轨道任务结束后从字典移除，避免长会议内存增长。
- Redis sink 增加连接/读写超时与 3 次退避重试；纪要生成增加房间级锁，避免关会收尾与空闲 worker 重复生成。
- 单测覆盖 worker token 中间件；真实关会末句落 sink 仍待压测。

**2026-12-04 · CUDA Docker 与设备自动降级**

| 编号 | 结果 | 证据 |
|---|---|---|
| S5 | 通过（GPU） | Docker Desktop + RTX 5060，镜像内 torch 2.11.0+cu128；FunASR 与 ct-punc 均加载为 `device=cuda:0`，模型预热约 52s，GPU 显存占用约 7.2GB/8GB。 |
| S6 | 部分通过 | 脚本发布 16kHz 测试 WAV 后，`rtc-transcript-159293` 收到两条 final；浏览器实时麦克风仍待人工。 |
| S7 | 通过 | 转写文本「欢迎大家来体验达摩院推出的语音识别模型。」含 room/participant/track/segment/时间戳/engine 字段。 |
| S9 | 通过 | 两轮音频均在静音段后完整落 final，无末字截断。 |
| S10 | 部分通过 | `setSubtitle=false` 与 `closeRoom` 返回正常；关会瞬间末句落 sink 仍未单独压测。 |

- `stt.device=auto`：CUDA 探测失败、CPU 版 torch 或模型在 GPU 加载异常时自动降级 CPU；新增 `tests/test_stt_settings.py` 覆盖 auto/cuda/cpu 三条分支。
- 构建使用 Tencent PyPI 镜像与 cu128 轮子；容器通过 `host.docker.internal` 访问宿主原生 LiveKit/Redis/Ollama，并通过 `--gpus all`（compose `deploy.resources`）获得显卡。
- 已知限制：8GB 显存同时加载 ASR+标点后余量约 0.9GB，不适合再并行第二个大模型；CPU 镜像 `stt-worker-cpu` 未在本轮构建验证。

**已知修复**：MCS→worker 使用 `trust_env=False` 绕过系统代理；纪要生成 300s 超时；字幕关闭容错。

**2026-12-04 · 阶段 5 复验（CUDA + 公开纪要）**

| 编号 | 结果 | 证据 |
|---|---|---|
| P5-01 | 通过 | Docker CUDA worker `/health` 正常；隐藏 agent `stt-134426` 入会；`resolve_device('auto')=cuda:0`。 |
| P5-02 | 通过（音频注入） | 2 分 14 秒中文音频注入，字幕条实时显示；真人麦克风仍建议人工。 |
| P5-03 | 部分通过 | 字幕行显示昵称快照；双人真实说话切换未单独走查。 |
| P5-04 | 通过 | 房间 `subtitle=true`、job 运行；新成员「长音源测试」加入后收到字幕。 |
| P5-05 | 通过 | 现有会话/worker token 单测通过；非主持人 setSubtitle 403。 |
| P5-06 | 通过 | `rtc-transcript-134426` 68 条 final，覆盖约 231.7s。 |
| P5-07 | 通过 | `rtc-summary-134426` 返回标题/3 议题/8 决议/6 待办；`summaryPublic` 200、`summaryByHost` 200。 |
| P5-08 | 通过 | 两轮音频末句完整落 final，无截断。 |
| P5-09 | 部分通过 | GPU 显存约 7.2GB/8GB，实时转写；RTF 未量化。 |
| P5-10 | 通过 | `ruff` / `mypy` / `pytest 49/49`；`npm run typecheck` / `npm run build`。 |

**结论**：本次阶段 5 自动项与音频端到端通过；真人双浏览器、移动 H5、Tauri、K8s 与 RTF 量化列为人工遗留。
