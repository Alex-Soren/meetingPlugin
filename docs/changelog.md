# 变更登记簿

约定：时间倒序；每条 `## YYYY-MM-DD[ ~ MM-DD] · 主题`，正文五段——**提交 / 更新 / 新特性 / 遗留 / 验收**。重大变更必须登记（CLAUDE.md 关键约束 7、git 技能 4.1、change-review 完整性检查三点互锁）。

## 2026-12-04 · 本次阶段性验收

**提交**：本次提交。

**更新**：
- 阶段 5 复验：CUDA worker、音频注入字幕、纪要生成/公开查询、末句完整、质量门禁。
- `docs/modules/stt/acceptance.md` 增补 P5-01～P5-10 复验表。

**新特性**：
- 本次交付包含 STT CUDA 自动降级、首页历史纪要、媒体权限/举手修复、弹层可读性。

**遗留**：
- 真人双浏览器、移动 H5、Tauri、K8s 未在本轮自动验收；RTF 未量化；公开纪要仅 demo 策略。

**验收**：通过（自动项与音频端到端）；人工项见 STT acceptance。

## 2026-12-04 · 首页纪要公开可见（demo）

**提交**：本次提交。

**更新**：
- 新增 `GET /mcs-api/room/summaryPublic`：仅对 `status=2` 的已结束会议公开只读，无需 token；进行中的房间返回 403，不提供匿名生成。
- `RoomInfo` 增加 `has_summary`：列表/单查询批量检查 Redis `rtc-summary-<room>`；首页仅对已生成纪要的已结束会议显示「纪要」按钮。
- 当日会议列表按开始时间倒序；`SummaryPanel` 增加 `session/host/public` 三种模式，public 模式只展示、不显示「生成纪要」。
- OpenAPI 与 `web/src/api/schema.d.ts` 重新生成；安全/API 约束与 MCS 设计文档补充公开接口的 demo 例外说明。
- README 顶部新增会中字幕与首页纪要两张预览图（`docs/assets/`），便于直接查看界面。

**新特性**：
- demo 首页任何访问者都能查看已结束会议纪要，不再依赖本机 host token。

**遗留**：
- 房间号可枚举，公开纪要仅适合 demo；生产必须改为 host/成员鉴权或带签名的分享链接。
- 没有纪要的已结束会议不显示入口；纪要生成后需刷新列表才能出现按钮。

**验收**：`summaryPublic` 实测已结束 200、不存在 404、进行中 403；列表 `has_summary` 实测 134426=true、952026=false；`ruff` / `mypy` / `pytest 49/49`；`npm run typecheck` / `npm run build`。

## 2026-12-04 · 首页历史纪要与浮层可读性

**提交**：本次提交。

**更新**：
- 新增 `GET/POST /mcs-api/room/summaryByHost`：host token 可读取/生成已结束会议纪要，供首页历史列表使用。
- 首页已结束会议行在持有该房间 host token 时显示「纪要」按钮，复用 `SummaryPanel` 的 `hostMode`。
- 设置抽屉（`.glass-drawer`）与纪要/通用弹窗（`.glass-modal`）改用 `--panel-solid`，不再透出背景视频；纪要弹窗补齐 `glass-modal` 类。
- 重新导出 `contracts/openapi.yaml` 并生成 `web/src/api/schema.d.ts`。

**新特性**：
- 会议结束后可在首页直接查看该场纪要，无需重新入会。

**遗留**：
- 纪要可见性依赖本机 localStorage 中的 host token；跨设备/分享链接未实现。
- 首页仍展示所有已结束会议，只有本机主持过的会议出现「纪要」按钮。

**验收**：`ruff` / `mypy` / `pytest 49/49`；`npm run typecheck` / `npm run build`；host 纪要接口实测 200/401/403；OpenAPI/TypeScript 重新生成。

## 2026-12-04 · 举手权限与错误提示收口

**提交**：本次提交。

**更新**：
- `build_join_token` 增加 `can_update_own_metadata=True`，修复举手时 LiveKit 返回 `does not have permission to update own metadata`。
- `Meeting` 的 `notice` 增加 4.5 秒自动清除，会控/媒体错误提示不再永久悬停。
- 本地生成 2 分 14 秒中文测试音源 `.runtime/test-audio/meeting-demo-zh.wav`（16kHz 单声道，Huihui 合成，含议题/决议/待办），用于字幕与纪要回归。

**验收**：`ruff` / `mypy` / `pytest 49/49` 通过；`npm run typecheck` / `npm run build` 通过；临时房间实测 `set_attributes({"isHandsUp":"true"})` 成功。

## 2026-12-04 · 字幕昵称快照

**提交**：本次提交。

**更新**：
- `SubtitleLine` 增加 `speaker` 昵称快照；`TranscriptionReceived` 收到字幕时解析 `participant.name` 并写入，成员离开后字幕条仍显示昵称而不是 identity。
- 新增 identity→name 缓存，成员从列表移除后 `nameOf` 回退到最近昵称；`SubtitleBar` 优先使用字幕行内的 `speaker`。

**验收**：`npm run typecheck`、`npm run build` 通过；Vite 开发模块已包含新逻辑，待会中离会字幕人工确认。

**遗留**：举手 `setAttributes` 缺少 LiveKit metadata 权限、错误提示不自动消失，按用户要求会后修复。

## 2026-12-04 · Git Bash 原生 LiveKit 启动支持

**提交**：本次提交。

**更新**：
- `scripts/run_livekit_native.sh` 支持 MINGW/MSYS/CYGWIN，自动选择 Windows 二进制与 `.venv/Scripts/python.exe`；Git Bash 下必须显式传 `--node-ip`。
- README、onboarding、原生 LiveKit 部署文档补充 Git Bash 启动命令。

**验收**：Git Bash 下 `./scripts/run_livekit_native.sh --node-ip 192.168.20.97` 成功拉起 LiveKit 并连接 Redis。

## 2026-12-04 · 媒体安全上下文守卫

**提交**：本次提交。

**更新**：
- 新增 `web/src/sdk/mediaSupport.ts`：在摄像头/麦克风/屏幕共享前检查 `window.isSecureContext` 与 `navigator.mediaDevices`。
- `Meeting` 的入会自动开麦/开摄像头、麦克风/摄像头/共享开关，以及设备检测、入会前权限申请统一接入该守卫；非 localhost 的 HTTP 页面给出可操作提示，不再抛 `getUserMedia` 的 TypeError。
- onboarding 与 Web 设计文档补充 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`、Chrome 启动参数、HTTPS+wss 三种方案，以及切换 origin 会丢 host token 的提醒。

**新特性**：
- 局域网 HTTP 打开页面时会明确提示改用 `http://localhost:8010`，避免误判为设备或浏览器故障。

**遗留**：
- 局域网/手机要真正使用摄像头/麦克风仍需 HTTPS 前端 + `wss` LiveKit，当前 dev 未配置 TLS。

**验收**：`npm run typecheck`、`npm run build` 通过；前后端服务重启后 health 正常。

## 2026-12-04 · STT CUDA 容器优先与本地环境重建

**提交**：本次提交。

**更新**：
- STT `device` 默认改为 `auto`：加载前探测 CUDA 并做小算子自检，不可用或模型在 GPU 加载失败时自动降级 CPU；FunASR 与标点模型按实际设备缓存，避免重复撞 CUDA。
- `Dockerfile.stt` 默认安装 cu128 版 PyTorch（RTX 50 系可用），基础镜像与 PyPI 源可通过构建参数覆盖；新增 `deploy/local/docker-compose.stt-native.yml`（NVIDIA GPU reservation + 原生 LiveKit 混合部署）与 `deploy/dev/config.stt-native.yaml`。
- README、onboarding、STT 设计、原生 LiveKit 部署文档补充 Docker CUDA 启动与 CPU 兜底路径；本地 `config.yaml` 补齐 worker token。

**新特性**：
- STT 默认在 Docker Desktop GPU 容器内运行，复用宿主原生 LiveKit、Redis、Ollama 与仓库 `models/` 缓存；CUDA 不可用时无需改配置即可回落 CPU。
- Docker 拿不到 GPU 时可切 `--profile ai-cpu` 使用 CPU 镜像，两条路径共用同一份代码与自动降级逻辑。

**遗留**：
- CPU 镜像 `stt-worker-cpu` 未在本次构建；双浏览器实时字幕/纪要仍建议人工回归。

**验收**：`ruff` / `ruff format --check` / `mypy` 通过；`pytest 49/49`；CUDA 镜像构建成功（torch 2.11.0+cu128），worker `/health` 正常，RTX 5060 上 FunASR 加载为 `device=cuda:0`，16kHz 测试 WAV 端到端转写并写入 Redis（`rtc-transcript-159293`）；双浏览器实时麦克风与纪要仍待人工回归。

## 2026-12-04 · 新会话接手文档与文档校正

**提交**：本次提交。

**更新**：
- 新增 `docs/onboarding.md`：新目录/新会话的工作目录、git 身份、本地必需文件、启动顺序、端口、密钥、鉴权速查、门禁与已知限制。
- README、docs 索引、CLAUDE.md 增加接手入口；CLAUDE 修正 `meeting/config.py` 并非 pydantic-settings、补充 compose/K8s/worker token 配置说明。
- 修正架构文档中已过时的“K8s Helm / Redis 注册表 / 自动扩容”描述，改为原生清单、进程内 registry、容量不足 503。
- 部署/Web/STT/契约验收补充本轮鉴权、信令、worker token、收尾与生成命令记录；修正不存在的 `npm run generate:api` 说明。
- 清理文档示例口令的多余花括号，避免误导。

**新特性**：
- 在新目录打开会话时可直接按 onboarding 清单恢复环境，减少端口冲突、密钥不一致和遗漏忽略文件的问题。

**遗留**：
- 仍需真实双浏览器与 K8s 集群人工验收；应用镜像/STT 镜像未在本机完整构建。

**验收**：文档链接检查、示例密钥占位扫描通过；`ruff` / `mypy` / `pytest 46/46` / web build 保持通过。

## 2026-12-04 · 房间会话鉴权与全量修复

**提交**：本次提交。

**更新**：
- 鉴权：新增房间会话 token（`kind=session`）与 host token（`kind=host`）；会控/成员/字幕/纪要接口改为 Bearer 会话 token，服务端从 token subject 取用户 ID；创建者入会必须携带 host token；预约修改/取消只接受 host token；新增 `POST /room/refreshHostToken`，主持权转交后新主持人可换发 host token。
- SFU 管理面（注册/心跳/节点/排空）改为 admin JWT；STT worker `/v1/*` 支持 `X-Worker-Token`，`/health` 保持开放。
- LiveKit：入会 token 去除 `room_admin`、默认 1h TTL；单机与 K8s 的 `room.auto_create=false`，防止旧 token 重建幽灵房。
- 调度：创建/预约先解析全局人数上限再选点；房间数/成员容量不足直接返回 503，不再回退超卖节点。
- 事务：入会首次建房、关会、取消/修改预约、主持权转交、会控更新加行锁；重复关会返回 `closed=false`；建房/预约会议号冲突回滚并清理空房。
- 契约：`joinRoom`/`fastRoom` 返回 `session_token`/`host_token`；补充长度、ID 字符集、人数、预约时间范围校验；修改预约支持显式清空 `scheduled_end`。
- STT：取消/关会时先刷出缓冲和最后一句再退出；轨道任务结束后从字典清理；Redis sink 增加 3 次退避重试；纪要生成加房间级锁、忽略环境代理、防重复生成。
- 部署：compose 应用栈补齐迁移、数据库/Redis/LiveKit/worker token 环境变量、Web 内置 nginx 代理与 STT 服务；K8s 增加 `/rtc` 信令入口、`public_ws_url`、CPU STT、模型可写缓存、Ollama 清单与 worker token；新增根/前端 `.dockerignore`。
- 前端：登录后自动带会话 token；创建/预约保存 host token、重入会与预约编辑自动携带；断线自动退出；屏幕共享音频播放；成员被关闭麦克风/摄像头/共享时立即收口；切换媒体失败提示；聊天 4000 字/14KB 上限与输入法回车处理；本机身份首次运行即落盘；释放文件 blob URL。
- 文档：更新安全/API 约束、MCS 设计、K8s/部署说明与验收记录。

**新特性**：
- 无账号体系下也有可验证的主持人身份与房间级权限；会控接口不再信任客户端自报 `user_id`。
- 大房间不会因调度回退被塞进超容量节点；关会/重入会/预约修改的竞态有数据库行锁保护。
- 浏览器断线、屏幕共享声音、会控开关和聊天边界行为完整。

**遗留**：
- 会控权限是客户端收口 + 服务端校验开关，未撤销已发布轨道的 LiveKit publish 权限。
- STT 镜像未在本机完成完整构建验证；GPU 需自行替换 CUDA 基础镜像。

**验收**：`ruff` / `mypy` 通过；`pytest 46/46`；`npm run typecheck`、`npm run build` 通过；OpenAPI/TS 重新生成；待人工双浏览器验证主持人重入、预约编辑、断线退出与屏幕共享音频。

## 2026-12-04 · 数据库迁移与模型注释

**提交**：本次提交。

**更新**：
- 迁移 `0001_initial`、`0002_meeting_creator_name` 补充中文说明：表用途、关键列、索引、回滚顺序与既有数据回填原因。
- ORM 模型补充字段注释：会议状态/时间/SFU 节点、节点容量、纪要、用户角色与密码哈希。
- `db/base.py`、`db/session.py`、`migrations/env.py` 补充基类、连接池、同步迁移连接说明。
- 新增 `meeting/db/migrations/README.md`：迁移命名、可逆性、默认值、命令与表职责。

**新特性**：
- 数据库结构与迁移意图可直接从脚本阅读，降低接手和回滚成本。

**遗留**：
- 表/列级数据库 COMMENT 未写入 DDL；本次只补代码注释，避免产生额外迁移。

**验收**：`ruff` / `mypy` 通过；`pytest 35/35`；`alembic upgrade head` 正常。

## 2026-12-04 · 离线部署包

**提交**：本次提交。

**更新**：
- 新增 `scripts/build_offline_bundle.py`：打包源码、LiveKit 全平台二进制、`docker save` 镜像、安装器和 `SHA256SUMS`。
- 新增 `scripts/offline_install.sh` / `.ps1`：目标机校验、解压源码、安装二进制、导入镜像。
- 新增 `docs/modules/deploy/offline-bundle.md`，README 与部署设计补充入口。
- 支持默认基础镜像、`--app-images`、`--with-ollama`、自定义 `--image`、`--skip-images` / `--skip-binaries` / `--no-source`。

**新特性**：
- 无外网目标机可一次性完成源码、LiveKit 二进制和 Docker 镜像部署。

**遗留**：
- 离线包不包含 Python 虚拟环境和 npm 依赖；应用部署优先使用已构建镜像。
- 应用镜像需在构建机提前构建；`--app-images` 只负责打包，不隐式构建。

**验收**：构建脚本 `--skip-images` 生成源码+二进制包并通过 SHA256 校验；安装脚本语法/清单校验通过；镜像打包路径已用 Docker CLI 实测。

## 2026-12-04 · 原生 LiveKit 与混合部署

**提交**：本次提交（哈希随历史重写变化）。

**更新**：
- 新增 `scripts/fetch_livekit.py`：从官方 release 下载 Windows/Linux 全部官方平台二进制，校验 `checksums.txt`，落到项目 `.runtime/livekit/<version>/<platform>/`；`.runtime/` 不入库。
- 新增 `scripts/render_livekit_config.py`，统一生成原生配置（node_ip、Redis、webhook、UDP 端口）。
- `scripts/run_livekit_native.ps1` 改为项目内二进制 + 自动下载，新增版本/Redis/webhook/UDP 参数；新增 Linux `scripts/run_livekit_native.sh`。
- 新增 Linux `deploy/local/docker-compose.livekit-host.yml`，通过 `network_mode: host` 绕过 Docker 用户态 UDP 转发。
- 新增 `docs/modules/deploy/native-livekit.md`：Windows/Linux、多 SFU、混合部署、防火墙与排查；README/部署设计/验收同步更新。

**新特性**：
- 项目内可直接下载并运行官方 LiveKit 二进制；Windows 不再依赖 Docker Desktop UDP 转发；Linux 支持原生或 host 网络；macOS 无官方二进制，仍需 Docker Desktop 或自行编译。
- 多 SFU 混合部署：各节点原生运行、共享 Redis/keys，MCS 按 `livekit.nodes` 调度。

**遗留**：
- 官方 release 无 macOS 二进制；macOS 仍需 Docker Desktop 或自行编译。
- 未做真实多机弱网压测；UDP 防火墙需按部署环境放行。

**验收**：官方 Windows/Linux 二进制下载与 SHA256 校验通过；`livekit-server --version` 返回 `1.13.11`；Linux host 网络 compose `config` 通过；PowerShell 脚本语法通过；文档与脚本均无旧系统术语。

## 2026-12-04 · 项目文档全面汉化

**提交**：历史提交（docs: 全面汉化项目文档与接口说明）。

**更新**：
- 项目自有文档统一中文：README 的 “Quick Start” 改为“快速开始”，docs 内 “Phase” 改为“阶段”，契约/部署/提示词等英文模块名改为中文。
- 验收状态统一中文：`PASS/PARTIAL/MANUAL/BLOCKED/FAIL` 全部替换为“通过/部分通过/待人工/阻塞/未通过”。
- OpenAPI 文档同步汉化：路由 tag 改为中文，26 个接口补充中文 `summary`。
- 新增 `docs/constraints/documentation.md`，明确项目自有文档中文规则、技术专有名词例外、状态词统一口径与检查项；CLAUDE/docs 索引已登记。

**新特性**：
- 文档阅读与验收口径统一中文；Swagger 接口列表中文可读。

**遗留**：
- 第三方引用资料（`apple-design` 的 Apple HIG 原文）保留英文并注明来源；代码标识、命令、路径、协议字段不翻译。

**验收**：文档英文长句扫描只剩命令/技术标识；`ruff`/`mypy`/`pytest 35` 通过；OpenAPI/TS 重新生成；web build 通过。

## 2026-12-04 · 补齐旧 MCS 收尾能力

**提交**：历史提交（feat(mcs): 补齐关会收尾、重启对账与成员查询）。

**更新**：
- `closeRoom` 成功后后台执行 `DELETE /v1/jobs/{room}` 停字幕，再 `POST /v1/summary/{room}` 立即生成纪要；无转写 404 忽略，重复触发按房间去重。
- MCS 启动增加 `recover_running_rooms()`：按节点 `ListRooms` 对账 `status=1` 记录，SFU 已不存在的房间置为 `status=2`；节点不可达时保留原状。
- 新增 `GET /mcs-api/room/members`：从 LiveKit 在线参与者映射成员列表，过滤 `hidden` 与 `stt-*` Agent，返回昵称、用户 ID、主持人、麦克风/摄像头、举手状态。
- 重新导出 OpenAPI 与 TS 类型；补充 MCS 设计/验收记录。

**新特性**：
- 关会后字幕 job 不再悬挂，纪要无需等空闲扫描；MCS 重启后的残留会议会自动收口；服务端可查询在线成员。

**遗留**：
- 旧观察者/指导者扩展角色、提醒、异常关房、监控/节点管理接口未迁移（按范围裁剪）。

**验收**：单测 35/35、ruff/mypy 零错误；实测关会 `DELETE /v1/jobs` 200 + 无转写 summary 404 跳过；`GET /room/members` 200；OpenAPI/TS 生成通过。

## 2026-12-04 · 设备检测状态机下沉 SDK

**提交**：历史提交（refactor(web): 设备检测接入 SDK 状态机）。

**更新**：
- 新增 `web/src/sdk/deviceTester.ts`：吸收旧 LAVDD 的 `Idle → Starting → Testing` 状态机，统一管理摄像头/麦克风/扬声器测试；开始前同步占用，停止/卸载后递增 token，迟到的 `getUserMedia` 结果会立即释放轨道。
- `DeviceCheck` 的 Camera/Mic/Speaker 全部改为通过 `deviceTester` 启停；切换 Tab 时显式 `dispose()`，组件卸载时释放本类测试并把父级状态归零。
- 保留原生 `getUserMedia + AnalyserNode` 电平/预览实现，不引入旧 `sfu-sdk` 依赖；扬声器测试仍用 Web Audio 振荡器。

**新特性**：
- 设备检测在切页、快速重复点击、权限弹窗未决、组件卸载时都不会残留媒体流；同一时刻只允许一路测试。

**遗留**：
- 状态机目前只覆盖设备检测弹层，未抽成跨页面公开 SDK API。

**验收**：`npm run build` 通过；浏览器实测摄像头/麦克风/扬声器依次启动、切页互斥、切回后标签恢复“未检测”，无 Busy 误报和流残留。

## 2026-12-04 · 设置弹层与自动画质修正

**提交**：历史提交（fix(web): 收紧设置弹层并改为自动订阅画质）。

**更新**：
- 设置弹层：`.settings-section` 不再按剩余高度拉伸；入会偏好改为“左标签 + 右开关”单行；弹层正文可滚动，`ant-modal-content` 补深色玻璃底与模糊，避免首页内容透出；身份 ID 使用等宽字体，复制改为按钮。
- 画质策略：移除顶栏手动画质下拉。发布端保持 3 档 simulcast（360/720/采集档），订阅端改为 `adaptiveStream: true` + `dynacast: true`，由 LiveKit 按窗口大小/带宽自动选层；顶栏连接质量文案增加“自动切换订阅画质”说明。

**新特性**：
- 设置弹层更紧凑可读；多档视频流自动订阅，不再要求用户手动选分辨率。

**遗留**：
- 采集分辨率仍可在设置里限制最高档（选 720p/360p 时发布层数相应减少）。

**验收**：`npm run build` 通过；浏览器截图检查设置弹层行布局与背景可读性、会中顶栏已无手动画质下拉。

## 2026-12-04 · 会中 UI 全量还原（身份/瓦片/聊天/首页）

**提交**：历史提交（feat(meeting): 还原会中 UI 与昵称头像体系）。

**更新**：
- 修复根因：`.tile-grid > div { display: contents }` 要求瓦片 wrapper，`Meeting.tsx` 恢复包装层；移除取最低 simulcast 层的错误统计徽标，顶栏会议号/名称恢复可见。
- 身份：新增 `sdk/profile.ts` 持久本机 ID + 昵称、`sdk/settings.ts` 入会偏好；加入/创建/预约全员带昵称；入会高级 ID 仅本次生效，不覆盖本机身份；设置支持昵称/ID/复制/重新生成。
- 后端：`JoinRoomParams.user_name`、`Create/ScheduleRoomParams.creator_name`、`JoinInfo.user_name/max_participants/actual_start`、`RoomInfo.creator_name/hasPassword`；token `SetName` 与 `userId` attributes；`meeting.creator_name` 迁移；新增 `/room/updateRoomAttributes` 会控接口。
- 会中：顶栏会议号/标题/计时/成员数/宫格-演讲者/画质/连接质量/本机身份徽标；瓦片彩色首字头像、名称条、主持人标签、发言高亮、画中画、名称标签开关；12 人/页分页与演讲者模式。
- 抽屉/聊天/Dock：成员头像/ID/角色、成员/聊天计数、邀请复制、会控权限、私聊/群聊、彩色头像、时间、未读徽标、localStorage 历史、文件收发（LiveKit `sendFile` + ByteStream）、主持人离开移交与结束确认、重连横幅。
- 首页：月历 + 按日议程、刷新/前后一天/今天、创建人/密码/时长/已结束态、预约编辑/取消、错误提示。
- 契约与类型：OpenAPI 与 `schema.d.ts` 重新生成；`api/client.ts` 补 `updateScheduledRoom`、`updateRoomAttributes`、`include_ended`。

**新特性**：
- 会中身份与昵称端到端可见；彩色首字头像；宫格/演讲者/分页；聊天文件与未读；会控权限；首页月历与预约编辑。

**遗留**：
- IAB 文件选择器不支持，文件发送自动化未验证；PiP 依赖浏览器能力；真机移动网络/摄像头效果待人工。
- 头像为纯色首字，不含图片上传/对象存储。

**验收**：ruff/mypy 零错误、pytest 32/32、`npm run build` 通过；浏览器实测两人宫格/演讲者、头像/名称、聊天未读数、会控开关、主持人结束按钮；1280×800 与 390×844 截图检查，无 `undefined` 文本。

## 2026-12-03 · 阶段 4 SFU 池 + 预约会议 + 三端运维物料

**提交**：历史提交（fix(stt): 就绪字幕纪要运行依赖与超时容错）、历史提交（feat(meeting): 完成 SFU 池调度、预约会议与成员控制）、历史提交（feat(deploy): 补齐 STT 镜像、K8s/Prometheus 与 Tauri 壳物料）。

**更新**：
- SFU 池：新增 `NodeRegistry` 周期性拉取官方 `RoomService.ListRooms`（房间/参与者/发布者数），按容量归一化计算负载并标记 offline；`scheduler` 支持 `balanced`/`concentrated`、draining 排除、预估人数容量匹配；新增 `/sfu/nodes`、`/sfu/drain`。
- 预约会议：`scheduleRoom / rooms / cancelScheduledRoom / updateScheduledRoom`；预约房首次入会才创建 SFU 房间，支持会前入会开关，返回计划/实际起止时间；首页预约弹窗与最近会议列表。
- 成员控制：单人静音 `muteParticipant`、改名 `renameParticipant`（同步 LiveKit participant name 与 attributes）；前端成员面板入口与改名弹窗。
- 私聊：聊天抽屉支持群聊/私聊会话切换，`destinationIdentities` 定向发送与按会话未读。
- 前端：会中页接入预约房信息、预约列表、移动端媒体查询；成员操作与设置抽屉整理；移除 `StrictMode` 双挂载导致的重复订阅。
- STT 运行：`--extras stt` 安装路径修正；FunASR 增加 `kaldi-native-fbank` 与 CPU torch 说明；worker 真实 E2E 跑通；setSubtitle 关闭在房间回收后容错返回 200；纪要生成超时放宽到 300s。
- 配置：`localhost` 在 Windows 优先解析 `::1` 导致 Docker Desktop 端口挂起，database/redis 默认改为 `127.0.0.1`；新增 `room.metrics_interval_sec`；STT 默认设备改为 CPU。
- 部署物料：新增 `Dockerfile.stt`、`deploy/k8s/*`（namespace/secrets/postgres/redis/livekit/mcs/stt-worker/web/ingress + README）、Prometheus 抓取配置、Tauri 2 桌面壳脚手架。
- 契约：OpenAPI 与 `web/src/api/schema.d.ts` 重新生成，覆盖预约/成员控制接口。

**新特性**：
- 多 SFU 池化调度与 drain 缩容；预约会议全流程；私聊、单人静音、改名；三端（移动样式/Tauri 壳）与 K8s/Prometheus 部署物料。

**遗留**：
- 多节点装箱、大房独占、故障重分配需两台以上 SFU 演练；HPA/压测未做。
- Tauri 未执行 `cargo tauri build`，签名分发未做；移动端未真机入会。
- 浏览器真人麦克风字幕、双说话人、长会纪要截断待人工验收；文件传输未做。

**验收**：ruff/mypy 零错误、pytest 30/30、web `tsc + vite build` 通过；真实 LiveKit + CPU FunASR + Ollama 跑通字幕落 Redis 与结构化纪要；预约创建→提前入会→关闭→取消 curl 全流程通过；字幕关闭容错 200。

## 2026-12-03 · 阶段 5 字幕与纪要

**提交**：历史提交（feat(stt): 实现 阶段 5 字幕与 AI 纪要）、历史提交（fix(stt): 字幕启停先保证 worker 与房间状态一致）、历史提交（fix(stt): worker 隔离到 18090 并禁用本地代理）。

**更新**：
- STT worker：移植旧工程的 FunASR/sherpa 引擎、600ms 流式断句、ct-punc、隐藏参与者订阅、transcription 发布、Redis sink；同库双入口，`poetry run meeting stt` 启动控制面 :18090（`/v1/jobs`、`/v1/summary`）。
- MCS：实现 `/room/setSubtitle`（主持人校验、房间 metadata 同步、启停 worker、agent token 带 hidden/agent/can_subscribe）；`/room/summary` 代理 worker 生成/读取。
- 前端：`TranscriptionReceived` 字幕条（移植旧 demo 去重逻辑）、房间级字幕开关同步（`RoomMetadataChanged`）、纪要面板（生成/读取/结构化展示）；Dock 新增「字幕」「纪要」。
- 契约：`SummaryRequest.generate`；OpenAPI 与 TS 类型重新生成。

**新特性**：
- 会中实时字幕（interim/final + 说话人昵称）、主持人房间级开关、会后 AI 结构化纪要。

**遗留**：
- 本机未安装 `stt` 依赖（livekit rtc / funasr / sherpa / numpy），真实字幕与纪要待 `poetry install --extras stt`、模型和 Ollama 就绪后验收。
- 长会纪要仍是头尾截断；closeRoom 末句 flush 未实测。

**验收**：ruff/mypy 零错误、pytest 23/23、web `tsc + vite build` 通过；字幕/纪要端到端待 worker 启动后人工验收。

## 2026-12-03 · 阶段 3 第二批：旧 UI 移植 + 设备检测 + 虚拟背景

**提交**：历史提交（feat(web): 移植旧版玻璃 UI，新增设备检测与虚拟背景）。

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
- 私聊/文件传输、字幕条与纪要面板未做（字幕/纪要在 阶段 5）。
- 虚拟背景与摄像头取流需真机人工验收。

**验收**：`tsc --noEmit && vite build` 通过；首页与设备检测弹层已用浏览器截图确认；真机摄像头/虚拟背景待人工验收。

## 2026-12-03 · 阶段 3 核心交互（第一批）

**提交**：历史提交（feat(meeting): 阶段 3 核心交互与三路画质选择）。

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

**提交**：历史提交（fix(web): 提升远端画质并支持本机原生 LiveKit 调试）。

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

## 2026-12-03 · 阶段 2 会议核心

**提交**：历史提交（feat(mcs): 实现 阶段 2 会议核心）。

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

**验收**：P2-01/03/05/06/09 通过；P2-02/04 待人工；P2-07/08 部分通过。详见 `docs/phases/phase-2-meeting-core.md`。

## 2026-12-03 · 阶段 1 工程框架搭建

**提交**：历史提交（feat(framework): 初始化 meetingPlugin 工程框架与验收体系）。

**更新**：
- 新建独立项目 `meetingPlugin`，Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.x + Alembic + Poetry + Typer，镜像 tms 的工程约定。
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
- 会议生命周期、鉴权、webhook、池调度完整实现、字幕/纪要逻辑均为阶段化占位（阶段 2/4/5）。
- STT 引擎/Agent/sink/summary 仅接口骨架，实际逻辑待 阶段 5 从旧工程 STT 服务搬迁。
- 前端仅健康检查骨架，会议 UI 待 阶段 2/3。
- 宿主端口避让已写入配置：postgres 55432、redis 56379、MCS 18000（本机 5432/6379/8000 被既有服务占用）；容器运行在 Windows Docker Desktop（desktop-linux）。
- WSL 原生 docker 中的 meetingPlugin 容器与旧工程 Prometheus 组件已清理（相关镜像/配置/数据卷保留，可重建）。

**验收**：阶段 1 通过 15/15（见 `docs/phases/phase-1-framework.md` 交付记录）。要点：poetry install 成功；compose 组件健康（postgres/redis/livekit）；alembic 建表 4 张；`/health` 200、`/docs` 200、桩端点 501 统一响应；OpenAPI→TS 生成链与字段传播（trace_id 1/1→0/0）验证；ruff/mypy 零错误、pytest 14/14；pre-commit 三项 Passed；技能 Junction 成功。
