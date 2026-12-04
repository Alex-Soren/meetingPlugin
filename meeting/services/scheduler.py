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
    """判断新房间是否还能落在该节点。

    - 房间数必须还有空位；
    - 预估人数 > 0 时按剩余成员容量装箱；预估为 0 表示未指定上限。
    任何一项不满足都视为“不匹配”，不再回退到超卖节点。
    """
    capacity = status.capacity
    if capacity is None:
        return True
    if capacity.rooms > 0 and status.rooms + 1 > capacity.rooms:
        return False
    if (
        expected_participants > 0
        and capacity.participants > 0
        and status.participants + expected_participants > capacity.participants
    ):
        return False
    return True


def select_node(
    nodes: Sequence[SFUStatus],
    strategy: str = "concentrated",
    expected_participants: int = 0,
) -> SFUStatus | None:
    """从在线且未 drain 的节点里选一台；没有满足容量的节点时返回 None。"""
    online = [node for node in nodes if node.online and not node.draining]
    if not online:
        return None
    candidates = [node for node in online if _fits(node, expected_participants)]
    if not candidates:
        return None
    if strategy == "balanced":
        return min(candidates, key=node_load)
    return max(candidates, key=node_load)
