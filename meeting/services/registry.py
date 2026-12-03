"""SFU 注册表（阶段 4 落地）。

- 注册：显式登记或配置清单/服务发现 → Redis `rtc-sfu-<id>` + `rtc-sfu-ids`。
- 心跳/指标：MCS 周期拉官方 Prometheus（`livekit_*`）+ RoomService.ListRooms。
- 掉线：超过心跳超时置 offline 并触发房间重分配。
"""

from __future__ import annotations


class NodeRegistry:
    """阶段 4 实现：节点注册、指标拉取、掉线检测。"""
