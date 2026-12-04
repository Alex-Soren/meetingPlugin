# STT 字幕/纪要模块设计

## 1. 定位

STT worker 以**隐藏参与者**加入房间，订阅成员音频，产出实时字幕（LiveKit transcription）与会后 AI 纪要。与 MCS 同库、独立进程（双入口②）。

## 2. 结构

```
meeting/stt/engines.py   ASR 会话：accept(pcm) 增量 / finish() 冲刷
meeting/stt/agent.py     隐藏参与者：订阅→VAD 断句→interim/final→发布
meeting/stt/jobs.py      按房间启停、并发控制、失败清理
meeting/stt/sink.py      final 写 Redis Stream rtc-transcript-<room>
meeting/stt/summary.py   读转写 → Ollama /api/chat format=json → 结构化纪要
meeting/worker.py        worker 入口（poetry run meeting stt）
```

## 3. 音频管线

- 16kHz 单声道，100ms 帧；600ms ASR chunk。
- 能量 VAD 约 600ms 判静音；interim 先发、final 落定。
- 句尾 `finish()` 用 `is_final=True` 零帧冲刷最后一个 token。
- final 同时：发布 transcription + 写 sink（Redis）。

## 4. 引擎

| 引擎 | 场景 | 说明 |
|---|---|---|
| FunASR paraformer-zh-streaming + ct-punc | GPU 主路径 | RTF 低；显存约 1.9GiB |
| sherpa-onnx streaming-zipformer-zh-14M int8 | CPU 兜底 | 轻量；CER 约 10.9% |

重依赖在 `pyproject.toml` 的 `stt` 可选组；控制面默认安装不拉 torch/funasr。

设备选择：

- `stt.device=auto`（默认）：加载模型前探测 `torch.cuda.is_available()` 并做一次显存小算子自检；CUDA 不可用、驱动/内核不兼容或模型在 GPU 加载失败时，记录告警并降级 CPU。
- 也可显式写 `cuda:0` / `cpu`；显式 CUDA 但不可用时同样降级，不阻塞 worker 启动。
- 容器部署：`Dockerfile.stt` 默认装 cu128 版 PyTorch；`deploy/local/docker-compose.stt-native.yml` 声明 NVIDIA GPU reservation。Docker 拿不到 GPU 时用 CPU 镜像 profile，代码侧仍保留自动降级兜底。

## 5. 与 MCS 的关系

- MCS 是唯一控制入口：`/room/setSubtitle` 校验主持人 → 写房间 metadata → 通知 worker 启停。
- 浏览器不直连 STT；STT 不持有全局密钥，token 由 MCS 签发。
- 一房一 SFU：每个房间只需一个 Agent，无需跨 SFU targets/sink 去重。

## 6. 纪要

- 触发：closeRoom、空闲、或手动 `/room/summary`。
- 输入：Redis `rtc-transcript-<room>`；超长按头尾截断（阶段 5 可升级分块滚动）。
- 输出：结构化 JSON 存 Redis `rtc-summary-<room>`（需要历史查询再落 Postgres）。

## 7. 资源与限制

- GPU：RTX 5060 8GB 单路 RTF≈0.047；1/2/4 路≈0.085/0.125/0.134。
- CPU：容器约 3.8GB 内存，零显存。
- 已知限制：不做声纹拆分；多人共用一支麦克风按 participant 归属；closeRoom 末句 flush 需阶段 5 验证；真实远场/口音待验收。
