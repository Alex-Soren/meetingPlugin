"""SFU 池调度：一房一 SFU，单轮打分 + 预估人数装箱。

- `balanced`：取当前最闲节点，把负载摊开；
- `concentrated`：取当前最满且仍能容纳预估人数的节点（填满一台再开下一台）。
drain 中的节点不参与新房间分配。
"""

from __future__ import annotations

from collections.abc import Sequence

from meeting.schemas.sfu import SFUStatus


def node_load(status: SFUStatus) -> float:
    """节点负载（0~1 量级）：优先用计算出的瓶颈负载，否则取各维度最大值。"""
    if status.limit_load > 0:
        return status.limit_load
    return max(status.load, status.cpu_load, status.net_load, status.mem_load)


def _fits(status: SFUStatus, expected_participants: int) -> bool:
    capacity = status.capacity
    if capacity is None or capacity.participants <= 0:
        return True
    return status.participants + expected_participants <= capacity.participants


def select_node(
    nodes: Sequence[SFUStatus],
    strategy: str = "concentrated",
    expected_participants: int = 0,
) -> SFUStatus | None:
    """从在线且未 drain 的节点里选一台；优先满足预估人数。"""
    online = [node for node in nodes if node.online and not node.draining]
    if not online:
        return None
    fitting = [node for node in online if _fits(node, expected_participants)]
    candidates = fitting or online
    if strategy == "balanced":
        return min(candidates, key=node_load)
    return max(candidates, key=node_load)
