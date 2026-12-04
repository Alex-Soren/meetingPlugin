# docs 目录索引

每篇文档一行定位，按"想做什么 → 看什么"组织。

## 架构与约束

| 文档 | 内容 |
|---|---|
| [onboarding.md](onboarding.md) | **新会话 / 新目录接手清单**：工作目录、本地必需文件、启动顺序、密钥、鉴权速查、门禁、已知限制 |
| [architecture.md](architecture.md) | **架构总览**：目标边界、组件与官方依赖（零 fork）、一房一 SFU 池化、契约单一源、双入口、三端、存储、部署、阶段路线、风险 |
| [constraints/architecture.md](constraints/architecture.md) | 架构硬约束：零 fork、一房一 SFU、池调度只依赖官方指标、契约单一源、双入口、不做的组件 |
| [constraints/coding.md](constraints/coding.md) | 编码约束：Python 3.13、异步纪律、分层、Pydantic/SQLAlchemy、质量门禁、命名 |
| [constraints/api.md](constraints/api.md) | API 契约约束：单一来源、路径、统一响应、鉴权、字段校验、文档联动 |
| [constraints/security.md](constraints/security.md) | 安全约束：密钥与配置、房间会话/host token、admin JWT、worker token、SFU token 权限、webhook 验签、传输、审计 |
| [constraints/documentation.md](constraints/documentation.md) | 文档语言与写作约束：项目自有文档中文、状态词中文、第三方引用例外、检查项 |

## 分模块设计与验收

| 文档 | 内容 |
|---|---|
| [modules/mcs/design.md](modules/mcs/design.md) | **MCS 控制面**：分层、端点（阶段化）、房间生命周期、池调度、发现与指标、webhook、存储、依赖 |
| [modules/mcs/acceptance.md](modules/mcs/acceptance.md) | MCS 验收：阶段 1/2/4/5 判据、人工项、交付记录 |
| [modules/stt/design.md](modules/stt/design.md) | **STT**：结构、音频管线、引擎、与 MCS 关系、纪要、资源与限制 |
| [modules/stt/acceptance.md](modules/stt/acceptance.md) | STT 验收：阶段 1/5 判据、人工项、交付记录 |
| [modules/web/design.md](modules/web/design.md) | **Web**：结构、官方能力映射、契约生成、三端策略、功能清单 |
| [modules/web/acceptance.md](modules/web/acceptance.md) | Web 验收：阶段 1/2/3/5/6 判据、人工项、交付记录 |
| [modules/contracts/design.md](modules/contracts/design.md) | **契约**：schemas→OpenAPI→TS 链路、规则、生成命令 |
| [modules/contracts/acceptance.md](modules/contracts/acceptance.md) | 契约验收：导出/生成/传播/无平行类型 |
| [modules/deploy/design.md](modules/deploy/design.md) | **部署**：本地组件、LiveKit 网络、配置、反代、K8s |
| [modules/deploy/native-livekit.md](modules/deploy/native-livekit.md) | **原生 LiveKit 与混合部署**：项目内二进制、Windows/Linux 启动、Docker host 网络、多 SFU、排查 |
| [modules/deploy/offline-bundle.md](modules/deploy/offline-bundle.md) | **离线部署包**：源码、LiveKit 二进制、Docker 镜像打包与目标机安装 |
| [modules/deploy/acceptance.md](modules/deploy/acceptance.md) | 部署验收：compose/健康/端口/密钥/弹性 |

## 分阶段验收

| 文档 | 内容 |
|---|---|
| [phases/phase-1-framework.md](phases/phase-1-framework.md) | **阶段 1 框架**：脚手架/技能/约束/验收体系，15 条可执行判据 |
| [phases/phase-2-meeting-core.md](phases/phase-2-meeting-core.md) | 阶段 2 会议核心：建房/入会/音视频/结束/webhook |
| [phases/phase-3-meeting-features.md](phases/phase-3-meeting-features.md) | 阶段 3 会议功能：成员/主持人/聊天/举手/共享/设备/背景 |
| [phases/phase-4-sfu-pool.md](phases/phase-4-sfu-pool.md) | 阶段 4 SFU 池：指标/选点/装箱/独占/drain/故障 |
| [phases/phase-5-stt-summary.md](phases/phase-5-stt-summary.md) | 阶段 5 字幕纪要：worker/字幕/开关/落库/纪要/资源 |
| [phases/phase-6-three-end-ops.md](phases/phase-6-three-end-ops.md) | 阶段 6 三端运维：H5/桌面壳/生产 compose/K8s/压测 |

## 开发提示词

| 文档 | 内容 |
|---|---|
| [prompt/README.md](prompt/README.md) | 开发提示词 目录约定（`docs/prompt/<module>/<topic>.prompt.md`） |

## 变更记录

| 文档 | 内容 |
|---|---|
| [changelog.md](changelog.md) | **变更登记簿**（时间倒序）：提交/更新/新特性/遗留/验收五段 |
