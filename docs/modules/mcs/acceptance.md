# MCS 验收

## 判定规则

- 每条判据给出验证方式与预期；自动项由 `acceptance-check` 执行并记录。
- 当前阶段未到期的判据标注阶段，不计入当期通过率。
- 存在 FAIL/BLOCKED 即判定未通过；MANUAL 不计入通过但需列出。

## 阶段 1 判据（框架）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M1 | 健康检查可用 | `curl -s localhost:18000/health` | 200，`status=ok,service=mcs` |
| M2 | OpenAPI 含契约 | `curl -s localhost:18000/openapi.json` | 含 `/health`、`/mcs-api/room/fastRoom`、`/mcs-api/room/setSubtitle`、`/mcs-api/sfu/heartbeat` |
| M3 | 未实现端点统一 501 | `curl -s -X POST localhost:18000/mcs-api/room/fastRoom -H 'Content-Type: application/json' -d '{}'` | HTTP 501，body `{code:501,success:false,...}` |
| M4 | 调度算法正确 | `poetry run pytest tests/test_scheduler.py` | balanced 取最闲、concentrated 取最满、全离线返回 None |
| M5 | 入会 token 可签发 | `poetry run pytest tests/test_livekit_token.py` | 产出三段式 JWT |
| M6 | 配置校验 | `poetry run meeting config-check` | 输出 `config ok` |
| M7 | 初始迁移可执行 | `poetry run alembic -c meeting/db/alembic.ini upgrade head` | 建表 meeting/sfu_node/summary/user |
| M8 | 质量门禁 | `ruff check . && mypy meeting && pytest` | 全部零错误/全绿 |

## 阶段 2 判据（会议核心）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M9 | 建房落库并选点 | 调 `fastRoom` 后查库 | meeting 行含 room_num、status=1、非空 sfu_id |
| M10 | 入会校验与 token | 正确/错误密码各一次 | 正确返回 JoinInfo；错误 4xx 统一响应 |
| M11 | 结束会议 | 调 `closeRoom` | status=2、SFU 房间删除、运行时清理 |
| M12 | webhook 验签 | 伪造签名 POST `/sfu/webhook` | 401，不落业务 |

## 阶段 4 判据（池调度）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M13 | 指标拉取与打分 | 模拟 Prometheus 响应 | 负载换算正确，选点符合策略 |
| M14 | drain 与故障重分配 | 节点下线演练 | 不再接新房；既有房重连后落到健康节点 |

## 阶段 5 判据（字幕/纪要）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M15 | 字幕开关鉴权 | 主持人/普通成员各一次 | 主持人成功写 metadata；成员 403 |
| M16 | 纪要生成/查询 | 会中说话后调 summary | 返回结构化纪要；可查询 |

## 未覆盖需人工

- 真实浏览器多人会议的主持人转交时序（阶段 2/3 人工走查）。
- 大规模节点故障的恢复时间（阶段 4 压测）。

## 交付记录

**2026-12-03 · Phase 2**：
- M9 PASS：fastRoom 建房并落库（`sfu_id=sfu1`、`status=1`）。
- M10 PASS：密码守卫单测通过；主持人/普通成员 token 的 `is_host` 正确。
- M11 PASS：非主持人 closeRoom 403；主持人 closeRoom 后 `status=2`、LiveKit 房间删除。
- M12 PASS：伪造签名 401；真实 LiveKit webhook（room_started）200 OK。
- 浏览器时序（音视频/共享/主持人转交）MANUAL，见 `docs/phases/phase-2-meeting-core.md`。

**2026-12-04 · 旧 MCS 收尾能力补齐**

- `closeRoom` 后台收尾：先 `DELETE /v1/jobs/{room}` 停字幕，再 `POST /v1/summary/{room}` 立即生成纪要；无转写 404 忽略。实测 `DELETE 200` + `summary 404 skip`。
- 启动对账：`recover_running_rooms()` 按节点 `ListRooms` 校验 `status=1` 记录，SFU 房间不存在则置 `status=2`；节点不可达时跳过，避免误杀。单测覆盖。
- 新增 `GET /room/members`：LiveKit 在线成员映射，过滤 `hidden` 与 `stt-*` Agent，返回昵称/ID/主持人/麦克风/摄像头/举手。
- 单测 35/35 通过；OpenAPI/TS 重新生成。
