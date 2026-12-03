"""SFU 池调度：一房一 SFU，单轮打分选优。

- `balanced`：取当前最闲节点，把负载摊开；
- `concentrated`：取当前最满节点，填满一台再开下一台（省钱、便于低峰 drain）。
阶段 4 在打分前追加容量/预估人数装箱与大房独占。
"""

from __future__ import annotations

from collections.abc import Sequence

from meeting.schemas.sfu import SFUStatus


def node_load(status: SFUStatus) -> float:
    """节点负载（0~1 量级）：优先用上报的瓶颈负载，否则取各维度最大值。"""
    if status.limit_load > 0:
        return status.limit_load
    return max(status.load, status.cpu_load, status.net_load, status.mem_load)


def select_node(nodes: Sequence[SFUStatus], strategy: str = "concentrated") -> SFUStatus | None:
    """从在线节点里选一台；无在线节点返回 None。"""
    online = [node for node in nodes if node.online]
    if not online:
        return None
    if strategy == "balanced":
        return min(online, key=node_load)
    return max(online, key=node_load)
