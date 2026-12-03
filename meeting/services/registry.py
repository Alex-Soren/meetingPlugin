"""SFU 注册表：从官方 RoomService 拉取节点负载，维护在线/负载/排空状态。"""

from __future__ import annotations

import asyncio
import logging

from meeting.config import LiveKitNode, get_settings
from meeting.schemas.sfu import NodeCapacity, SFUStatus
from meeting.services import livekit as livekit_service

logger = logging.getLogger(__name__)


def _capacity(node: LiveKitNode) -> NodeCapacity:
    return NodeCapacity.model_validate(node.capacity.model_dump())


def _compute_load(status: SFUStatus) -> tuple[float, str]:
    """负载取房间/成员/发布数占容量比例的最大值。"""
    capacity = status.capacity
    if capacity is None:
        return 0.0, ""
    candidates = [
        (status.rooms / capacity.rooms if capacity.rooms > 0 else 0.0, "room"),
        (status.participants / capacity.participants if capacity.participants > 0 else 0.0, "participant"),
        (status.publishers / capacity.publishers if capacity.publishers > 0 else 0.0, "publisher"),
    ]
    return max(candidates, key=lambda item: item[0])


class NodeRegistry:
    def __init__(self) -> None:
        self._nodes: dict[str, SFUStatus] = {}
        self._draining: set[str] = set()
        self._initialized = False

    def _ensure(self) -> None:
        if self._initialized:
            return
        settings = get_settings()
        for node in settings.livekit.nodes:
            self._nodes[node.name] = SFUStatus(
                name=node.name,
                api_url=node.api_url,
                ws_url=node.ws_url,
                metrics_url=node.metrics_url,
                capacity=_capacity(node),
                online=True,
                draining=node.name in self._draining,
            )
        self._initialized = True

    def snapshot(self) -> list[SFUStatus]:
        self._ensure()
        return list(self._nodes.values())

    def get(self, name: str) -> SFUStatus | None:
        self._ensure()
        return self._nodes.get(name)

    def set_draining(self, name: str, draining: bool) -> bool:
        self._ensure()
        node = self._nodes.get(name)
        if node is None:
            return False
        if draining:
            self._draining.add(name)
        else:
            self._draining.discard(name)
        node.draining = draining
        return True

    async def refresh(self) -> None:
        self._ensure()
        nodes = {node.name: node for node in get_settings().livekit.nodes}
        await asyncio.gather(
            *(self._refresh_one(nodes[name]) for name in list(self._nodes) if name in nodes),
            return_exceptions=True,
        )

    async def _refresh_one(self, node: LiveKitNode) -> None:
        try:
            rooms = await livekit_service.list_rooms(node)
        except Exception:
            current = self._nodes.get(node.name)
            if current is not None:
                current.online = False
            logger.warning("sfu node offline: %s", node.name, exc_info=True)
            return

        status = SFUStatus(
            name=node.name,
            api_url=node.api_url,
            ws_url=node.ws_url,
            metrics_url=node.metrics_url,
            rooms=len(rooms),
            participants=sum(room.num_participants for room in rooms),
            publishers=sum(room.num_publishers for room in rooms),
            capacity=_capacity(node),
            online=True,
            draining=node.name in self._draining,
        )
        status.load, status.limit_type = _compute_load(status)
        status.limit_load = status.load
        self._nodes[node.name] = status


_registry = NodeRegistry()


def get_registry() -> NodeRegistry:
    return _registry


async def start_refresh_loop() -> asyncio.Task[None]:
    interval = max(2, get_settings().room.metrics_interval_sec)

    async def loop() -> None:
        registry = get_registry()
        while True:
            try:
                await registry.refresh()
            except Exception:
                logger.exception("sfu registry refresh failed")
            await asyncio.sleep(interval)

    return asyncio.create_task(loop(), name="sfu-registry-refresh")


__all__ = ["NodeRegistry", "get_registry", "start_refresh_loop"]
