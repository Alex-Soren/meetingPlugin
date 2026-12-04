# MCS 验收

## 判定规则

- 每条判据给出验证方式与预期；自动项由 `acceptance-check` 执行并记录。
- 当前阶段未到期的判据标注阶段，不计入当期通过率。
- 存在 未通过/阻塞 即判定未通过；待人工 不计入通过但需列出。

## 阶段 1 判据（框架）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M1 | 健康检查可用 | `curl -s localhost:18000/health` | 200，`status=ok,service=mcs` |
| M2 | OpenAPI 含契约 | `curl -s localhost:18000/openapi.json` | 含 `/health`、`/mcs-api/room/fastRoom`、`/mcs-api/room/setSubtitle`、`/mcs-api/sfu/heartbeat` |
| M3 | 参数/业务错误统一结构 | 非法 `joinRoom` 请求 | HTTP 4xx，body `{code,success:false,msg,data:null}` |
| M4 | 调度算法正确 | `poetry run pytest tests/test_scheduler.py` | balanced 取最闲、concentrated 取最满、容量不足返回 None |
| M5 | 入会 token 可签发 | `poetry run pytest tests/test_livekit_token.py` | 产出三段式 JWT，无 `room_admin` |
| M6 | 配置校验 | `poetry run meeting config-check` | 输出 `config ok` |
| M7 | 初始迁移可执行 | `poetry run alembic -c meeting/db/alembic.ini upgrade head` | 建表 meeting/sfu_node/summary/user |
| M8 | 质量门禁 | `ruff check . && mypy meeting && pytest` | 全部零错误/全绿 |

## 阶段 2 判据（会议核心）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M9 | 建房落库并选点 | 调 `fastRoom` 后查库 | meeting 行含 room_num、status=1、非空 sfu_id |
| M10 | 入会校验与 token | 正确/错误密码、创建者带/不带 host token 各一次 | 正确返回 JoinInfo；创建者缺 host token 403；错误密码 4xx |
| M11 | 结束会议 | 带房间会话 token 调 `closeRoom` | status=2、SFU 房间删除、运行时清理；重复关会 `closed=false` |
| M12 | webhook 验签 | 伪造签名 POST `/sfu/webhook` | 401，不落业务 |
| M12b | 会控鉴权 | 无 token / 跨房间 token 调 `members`、`closeRoom` | 401 / 403；请求体 `user_id` 被 token subject 覆盖 |

## 阶段 4 判据（池调度）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M13 | 指标拉取与打分 | 模拟 Prometheus 响应 | 负载换算正确，选点符合策略 |
| M14 | drain 与故障重分配 | 节点下线演练 | 不再接新房；既有房重连后落到健康节点 |

## 阶段 5 判据（字幕/纪要）

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| M15 | 字幕开关鉴权 | 主持人/普通成员各一次 | 主持人成功写 metadata；成员 403；无会话 token 401 |
| M16 | 纪要生成/查询 | 会中说话后调 summary | 返回结构化纪要；可查询 |

## 未覆盖需人工

- 真实浏览器多人会议的主持人转交时序（阶段 2/3 人工走查）。
- 大规模节点故障的恢复时间（阶段 4 压测）。

## 交付记录

**2026-12-03 · 阶段 2**：
- M9 通过：fastRoom 建房并落库（`sfu_id=sfu1`、`status=1`）。
- M10 通过：密码守卫单测通过；主持人/普通成员 token 的 `is_host` 正确。
- M11 通过：非主持人 closeRoom 403；主持人 closeRoom 后 `status=2`、LiveKit 房间删除。
- M12 通过：伪造签名 401；真实 LiveKit webhook（room_started）200 OK。
- 浏览器时序（音视频/共享/主持人转交）待人工，见 `docs/phases/phase-2-meeting-core.md`。

**2026-12-04 · 旧 MCS 收尾能力补齐**

- `closeRoom` 后台收尾：先 `DELETE /v1/jobs/{room}` 停字幕，再 `POST /v1/summary/{room}` 立即生成纪要；无转写 404 忽略。实测 `DELETE 200` + `summary 404 skip`。
- 启动对账：`recover_running_rooms()` 按节点 `ListRooms` 校验 `status=1` 记录，SFU 房间不存在则置 `status=2`；节点不可达时跳过，避免误杀。单测覆盖。
- 新增 `GET /room/members`：LiveKit 在线成员映射，过滤 `hidden` 与 `stt-*` Agent，返回昵称/ID/主持人/麦克风/摄像头/举手。
**2026-12-04 · 房间会话 Token 与会控鉴权**

- `fastRoom`/`scheduleRoom` 返回 host token；创建者入会必须携带 host token，否则 403；普通成员不受影响。
- 会控/成员/字幕/纪要端点改为 `Authorization: Bearer <session token>`，服务端以 token subject 覆盖请求体 `user_id`；跨房间 token 403。
- SFU 注册/心跳/节点/排空改 admin JWT；STT worker `/v1/*` 支持 `X-Worker-Token`，`/health` 开放。
- LiveKit token 去除 `room_admin`、默认 1h；`room.auto_create=false`；关会/取消/入会读改写加行锁。
- 单测 46/46；新增 `tests/test_api_auth.py` 覆盖缺 token、跨房间、host token 类型、admin、worker token。
- 待人工：双浏览器验证主持人建立/重新加入、预约修改/取消、关会后返回首页。
