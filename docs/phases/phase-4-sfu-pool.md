# Phase 4 验收：SFU 池调度

## 目标

多 SFU 在线池：按官方指标选点、装箱、大房独占、缩容 drain、故障重分配。

## 验收判据

| 编号 | 判据 | 验证 | 预期 |
|---|---|---|---|
| P4-01 | 指标拉取 | 起 2 台 SFU，观察 MCS 日志/接口 | 每 10s 拉取官方 `RoomService.ListRooms`（房间/参与者/发布者数）计算负载；Prometheus 指标仅用于外部观测 |
| P4-02 | 选点策略 | 分别配置 balanced/concentrated 建房 | 分别落到最闲/最满节点 |
| P4-03 | 装箱 | 连续建房 | 填满一台再开下一台（concentrated） |
| P4-04 | 大房独占 | 预估超阈值建房 | 落到独占节点，不挤小房 |
| P4-05 | drain | 标记节点 drain | 不再接新房；既有房可继续 |
| P4-06 | 故障重分配 | kill 一台 SFU | 客户端重连后落到健康节点，业务状态恢复 |
| P4-07 | 掉线检测 | 停止心跳 | 超时置 offline，不再选点 |
| P4-08 | 门禁 | 质量门禁 | 全绿 |

## 回归纪律

- 调度单元测试覆盖打分/阈值/装箱边界。
- 故障演练需记录恢复时间与用户影响面。

## 未覆盖需人工

- Windows 下 CPU 指标缺失的降级打分效果。
- 跨 NAT 的 sidecar 方案（如启用）。

## 交付记录

**2026-12-03 · Phase 4（代码交付 + 单机/单元验收）**

| 编号 | 结果 | 说明 |
|---|---|---|
| P4-01 | PASS | `NodeRegistry` 启动刷新循环，按 `metrics_interval_sec=10` 调官方 `RoomService.ListRooms`；用房间数/参与人数/发布者数对容量归一化取最大值作为负载；单机 native LiveKit 下已验证。 |
| P4-02 | PASS（单测） | `balanced` 取最闲、`concentrated` 取最满；`tests/test_scheduler.py` 覆盖。 |
| P4-03 | PASS（单测） | 装箱策略连续建房优先填满同节点；容量边界有测试。 |
| P4-04 | PARTIAL | 建房按预估人数做容量匹配，超阈值只落满足容量的节点；真实“大房独占 + 多节点”需两台 SFU 演练。 |
| P4-05 | PASS（单测） | `set_draining` 后调度排除该节点；`/mcs-api/sfu/drain` 已提供。 |
| P4-06 | PARTIAL | 官方 webhook 处理 `room_finished`/`participant_left`；客户端依赖 LiveKit 自动重连，跨节点重建未做故障演练。 |
| P4-07 | PASS | 单节点 ListRooms 失败即标记 offline 并跳过选点。 |
| P4-08 | PASS | ruff/mypy 零错误、pytest 30/30、web tsc+vite build 通过。 |

**结论**：池化调度、drain、离线检测已按官方 API 落地并通过单元测试；多节点装箱、故障重分配、大房独占需两台以上 SFU 做人工演练。原计划“拉 Prometheus”改为 `RoomService.ListRooms`，避免依赖 fork 指标，官方 Prometheus 指标保留给监控。
