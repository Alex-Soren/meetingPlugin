# 架构约束（硬约束）

违反任一条即视为高优先级缺陷，不得合并。

## A1. 官方依赖零 fork

- livekit-server / livekit-api / livekit-client / track-processors 一律通过版本锁定使用。
- 不 vendored 第三方源码、不手改第三方包；需要特殊行为时在业务层封装或上报告上游。
- 升级第三方 = 改版本号 + 跑回归，不改源码。

## A2. 一房一 SFU

- 一个房间的媒体只落在一台 SFU 节点；不跨节点级联、不做房间状态同步。
- 一台节点承载多个房间（1:N）；禁止把"一房一 SFU"理解为独占服务器。
- 会议行直接 `sfu_id`，不建会议↔SFU 多对多映射表。

## A3. 池化调度只依赖官方指标

- MCS 从官方 Prometheus（`livekit_*`）与 `RoomService` 取节点状态；SFU 侧零自研。
- 选点逻辑集中在 `meeting/services/scheduler.py`；api 层不得自行选点。
- 缩容必须 drain；禁止直接下线仍有房间的节点。

## A4. 契约单一源

- `meeting/schemas` 是唯一契约源；OpenAPI 由 FastAPI 导出到 `contracts/openapi.yaml`。
- 前端类型由 OpenAPI 生成；禁止手写平行 TS 类型。
- 契约变更必须同步：schemas → openapi 导出 → 前端 client → docs/api。

## A5. 双入口进程隔离

- MCS 与 STT worker 是同一代码库的两个进程/入口；不合并为单进程。
- STT 重依赖只进 `stt` 可选组；控制面默认安装不得拉 funasr/torch。
- 推理不得阻塞 MCS 事件循环。

## A6. 不做的组件

以下不进入本仓：跨区域级联、集中监控、拉流/录制、跨系统互联。出现相关需求先评审范围，不默认恢复。
