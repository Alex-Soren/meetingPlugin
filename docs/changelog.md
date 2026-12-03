# 变更登记簿

约定：时间倒序；每条 `## YYYY-MM-DD[ ~ MM-DD] · 主题`，正文五段——**提交 / 更新 / 新特性 / 遗留 / 验收**。重大变更必须登记（CLAUDE.md 关键约束 7、git 技能 4.1、change-review 完整性检查三点互锁）。

## 2026-12-03 · Phase 5 字幕与纪要

**提交**：`cf911e2`（feat(stt): 实现 Phase 5 字幕与 AI 纪要）、`095021f`（fix(stt): 字幕启停先保证 worker 与房间状态一致）、`f45cb51`（fix(stt): worker 隔离到 18090 并禁用本地代理）。

**更新**：
- STT worker：移植旧工程的 FunASR/sherpa 引擎、600ms 流式断句、ct-punc、隐藏参与者订阅、transcription 发布、Redis sink；同库双入口，`poetry run meeting stt` 启动控制面 :18090（`/v1/jobs`、`/v1/summary`）。
- MCS：实现 `/room/setSubtitle`（主持人校验、房间 metadata 同步、启停 worker、agent token 带 hidden/agent/can_subscribe）；`/room/summary` 代理 worker 生成/读取。
- 前端：`TranscriptionReceived` 字幕条（移植旧 demo 去重逻辑）、房间级字幕开关同步（`RoomMetadataChanged`）、纪要面板（生成/读取/结构化展示）；Dock 新增「字幕」「纪要」。
- 契约：`SummaryRequest.generate`；OpenAPI 与 TS 类型重新生成。

**新特性**：
- 会中实时字幕（interim/final + 说话人昵称）、主持人房间级开关、会后 AI 结构化纪要。

**遗留**：
- 本机未安装 `stt` 依赖（livekit rtc / funasr / sherpa / numpy），真实字幕与纪要待 `poetry install --with stt`、模型和 Ollama 就绪后验收。
- 长会纪要仍是头尾截断；closeRoom 末句 flush 未实测。

**验收**：ruff/mypy 零错误、pytest 23/23、web `tsc + vite build` 通过；字幕/纪要端到端待 worker 启动后人工验收。

## 2026-12-03 · Phase 3 第二批：旧 UI 移植 + 设备检测 + 虚拟背景

**提交**：`b6225af`（feat(web): 移植旧版玻璃 UI，新增设备检测与虚拟背景）。

**更新**：
- 前端移植旧 demo 的液态玻璃设计系统与首页/会中页布局：`glass.css`、`index.css`、`JoinMeetingPage.css`、`EmceePage.css`、`VideoTile.css`、`SettingsModal.css`、`DeviceCheck.css`、`MediaEffectsPanel.css` 与壁纸；antd 深色玻璃主题（`theme/tokens`）。
- 设备检测：摄像头预览（分辨率档位）、麦克风电平与耳机监听、扬声器测试音；设备选择写入 localStorage，入会时按设备约束采集。
- 虚拟背景：官方 `@livekit/track-processors` + MediaPipe 0.10.14；`predev/prebuild` 自动同步 wasm（不入库）、模型入库；会中设置抽屉可切换模糊/自定义图片。
- 会中设置：`switchActiveDevice` 切换摄像头/麦克风/扬声器；虚拟背景在相机开启后生效。
- 首页改为旧版导航轨 + 玻璃窗体 + 功能卡片 + 快速加入条；会中页改为旧版玻璃顶栏、宫格、Dock 与成员/聊天抽屉。

**新特性**：
- 入会前可完成设备检测；会中可切换设备与虚拟背景；视觉回归旧 demo 的液态玻璃设计。

**遗留**：
- 旧首页的预约会议/月历未搬（后端尚无预约接口）。
- 私聊/文件传输、字幕条与纪要面板未做（字幕/纪要在 Phase 5）。
- 虚拟背景与摄像头取流需真机人工验收。

**验收**：`tsc --noEmit && vite build` 通过；首页与设备检测弹层已用浏览器截图确认；真机摄像头/虚拟背景待人工验收。

## 2026-12-03 · Phase 3 核心交互（第一批）

**提交**：`16d69dc`（feat(meeting): Phase 3 核心交互与三路画质选择）。

**更新**：
- MCS：新增 `/room/transferHost`、`/room/muteAll`、`/room/removeParticipant`（主持人校验，DB 与 LiveKit attributes 同步）；livekit 封装补充静音麦克风/移除成员。
- 前端：3 路画质选择（1080p/720p/360p，对应 HIGH/MEDIUM/LOW）；成员面板（主持人/静音/摄像头/举手状态）；举手；群聊（DataStream topic=chat）；屏幕共享画面独立展示；主持人移交/全体静音/移除入口。
- 契约：OpenAPI 与 TS 类型重新生成。

**新特性**：
- 保留 simulcast 三路订阅能力，可按需在高/中/低档之间切换。
- 主持人可在成员面板完成移交、全员静音、移除。

**遗留**：
- 设备检测页、虚拟背景（官方 track-processors）未做。
- 私聊/文件传输、单人静音、改名、全体静音后的状态确认未做。
- 界面为功能版，未做旧 demo 的完整视觉还原。

**验收**：后端 ruff/mypy 零错误、pytest 21/21；前端 tsc+vite build 通过。成员/主持人/聊天/举手/屏幕共享待双浏览器人工验收。

## 2026-12-03 · 视频清晰度与本机原生 LiveKit

**提交**：`02d954e`（fix(web): 提升远端画质并支持本机原生 LiveKit 调试）。

**更新**：
- 前端：采集钉 1080p，simulcast 360/720/1080，订阅端强制 `VideoQuality.HIGH`，`adaptiveStream=false`、`degradationPreference=maintain-resolution`；每路视频显示实际分辨率/丢包/发送端限制原因。
- 部署：新增 `scripts/run_livekit_native.ps1`，自动检测 LAN IP 生成运行时配置并启动官方 Windows LiveKit；`deploy/livekit.native.yaml` 入 gitignore。
- 文档：README 与 deploy 设计补充原生 LiveKit 调试方式。

**新特性**：
- 本机调试可绕开 Docker Desktop 的 UDP 用户态转发，媒体走 Windows 网络栈。

**遗留**：
- 其他设备/手机访问需把 `rtc.node_ip` 改为 LAN IP 并放行 Windows 防火墙。
- Docker compose 仍是部署默认；本机原生只是调试路径。

**验收**：待用户双窗口复测（远端清晰度、延迟、统计角标数值）。

## 2026-12-03 · Phase 2 会议核心

**提交**：`0df6f75`（feat(mcs): 实现 Phase 2 会议核心）。

**更新**：
- MCS：实现 `fastRoom/joinRoom/closeRoom/roomInfo`、JWT 鉴权（`/auth/token` + CLI `create-user`）、官方 webhook 验签与事件处理；`livekit` 服务封装（create/delete/list/update attributes）；主持人掉线转交。
- 前端：首页建房/入会；会议页（LiveKit 连接、本地/远端音视频、屏幕共享、离开/结束、主持人标识）。
- 契约：`JoinInfo.is_host`、`WebhookResult`；OpenAPI 与 TS 类型重新生成。
- 部署：`deploy/livekit.yaml` 增加 webhook 指向 MCS（`host.docker.internal:18000`）。

**新特性**：
- 端到端建房 → 入会 → 音视频 → 结束；非主持人关闭会议返回 403。
- webhook 验签：伪造签名 401，真实 LiveKit 事件 200。
- 主持人离开时服务端把最早入会成员提升为主持人（attributes `isHost` + DB `creator_id`）。

**遗留**：
- 浏览器双端音视频/屏幕共享/主持人转交时序待人工验收。
- 预约会议、MCS 重启恢复演练未做。
- 主持人权威仍以 `creator_id` 为准；JWT 鉴权已具备但会议端点尚未强制 Bearer。
- 纪要/字幕仍为阶段 5。

**验收**：P2-01/03/05/06/09 PASS；P2-02/04 MANUAL；P2-07/08 PARTIAL。详见 `docs/phases/phase-2-meeting-core.md`。

## 2026-12-03 · Phase 1 工程框架搭建

**提交**：`2877f82`（feat(framework): 初始化 meetingPlugin 工程框架与验收体系）。

**更新**：
- 新建独立项目 `meetingPlugin`（旧工程同级），Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.x + Alembic + Poetry + Typer，镜像 tms 的工程约定。
- 脚手架：`meeting/{main,cli,config,schemas,api,services,db,core,stt}`、`deploy/{local,dev}`、`web`（Vite+React）、`docs`。
- 约束体系：`CLAUDE.md`/`AGENTS.md` + `docs/constraints/{architecture,coding,api,security}.md`。
- 验收体系：`docs/modules/*/acceptance.md`（5 模块）+ `docs/phases/phase-1..6.md`。
- AI 技能：`write-api-docs`、`create-api-endpoint`、`create-db-model`、`change-review`、`git-commit-push-workflow`、`product-requirement-to-prompt`、`acceptance-check`；`.ai/skills` 单一源 + Junction 同步脚本。

**新特性**：
- MCS 骨架可启动：`/health`、`/docs`、`/openapi.json`；房间/字幕/纪要为阶段化契约占位。
- 契约单一源链路：`meeting/schemas` → `meeting export-openapi` → `contracts/openapi.yaml` → 前端 TS 生成。
- 池调度骨架：`select_node` 支持 balanced/concentrated；官方 livekit-api 入会 token 签发。
- 初始 Alembic 迁移：meeting（含 sfu_id）/ sfu_node / summary / user。
- 本地部署物料：compose（postgres/redis/livekit + 可选 ollama/app）、livekit 单 UDP mux + node_ip 说明、nginx。

**遗留**：
- 会议生命周期、鉴权、webhook、池调度完整实现、字幕/纪要逻辑均为阶段化占位（Phase 2/4/5）。
- 前端仅健康检查骨架，会议 UI 待 Phase 2/3。
- 宿主端口避让已写入配置：postgres 55432、redis 56379、MCS 18000（本机 5432/6379/8000 被既有服务占用）；容器运行在 Windows Docker Desktop（desktop-linux）。
- WSL 原生 docker 中的 meetingPlugin 容器与 旧工程 Prometheus 已清理（旧工程 Prometheus 镜像/配置/数据卷保留，可重建）。

**验收**：Phase 1 通过 15/15（见 `docs/phases/phase-1-framework.md` 交付记录）。要点：poetry install 成功；compose 组件健康（postgres/redis/livekit）；alembic 建表 4 张；`/health` 200、`/docs` 200、桩端点 501 统一响应；OpenAPI→TS 生成链与字段传播（trace_id 1/1→0/0）验证；ruff/mypy 零错误、pytest 14/14；pre-commit 三项 Passed；技能 Junction 成功。
