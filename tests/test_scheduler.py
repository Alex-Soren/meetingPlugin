from __future__ import annotations

from meeting.schemas.sfu import NodeCapacity, SFUStatus
from meeting.services.registry import _compute_load
from meeting.services.scheduler import node_load, select_node


def _node(
    name: str,
    load: float,
    online: bool = True,
    *,
    participants: int = 0,
    capacity: NodeCapacity | None = None,
    draining: bool = False,
) -> SFUStatus:
    return SFUStatus(
        name=name,
        load=load,
        limit_load=load,
        online=online,
        participants=participants,
        capacity=capacity,
        draining=draining,
    )


def test_node_load_prefers_limit_load() -> None:
    status = SFUStatus(name="a", load=0.2, cpu_load=0.5, limit_load=0.7)
    assert node_load(status) == 0.7


def test_balanced_picks_idlest() -> None:
    nodes = [_node("a", 0.2), _node("b", 0.6), _node("c", 0.4)]
    picked = select_node(nodes, "balanced")
    assert picked is not None
    assert picked.name == "a"


def test_concentrated_fills_fullest() -> None:
    nodes = [_node("a", 0.2), _node("b", 0.6), _node("c", 0.4)]
    picked = select_node(nodes, "concentrated")
    assert picked is not None
    assert picked.name == "b"


def test_all_offline_returns_none() -> None:
    nodes = [_node("a", 0.2, online=False), _node("b", 0.6, online=False)]
    assert select_node(nodes) is None


def test_draining_excluded() -> None:
    nodes = [_node("a", 0.9, draining=True), _node("b", 0.2)]
    picked = select_node(nodes, "concentrated")
    assert picked is not None
    assert picked.name == "b"


def test_expected_participants_bin_packing() -> None:
    capacity = NodeCapacity(participants=10)
    nodes = [
        _node("a", 0.9, participants=9, capacity=capacity),
        _node("b", 0.2, participants=1, capacity=capacity),
    ]
    picked = select_node(nodes, "concentrated", expected_participants=5)
    assert picked is not None
    assert picked.name == "b"


def test_no_fitting_node_does_not_oversell() -> None:
    capacity = NodeCapacity(participants=10)
    nodes = [
        _node("a", 0.9, participants=9, capacity=capacity),
        _node("b", 0.8, participants=8, capacity=capacity),
    ]
    assert select_node(nodes, "concentrated", expected_participants=5) is None


def test_room_capacity_exhausted_is_excluded() -> None:
    capacity = NodeCapacity(rooms=2, participants=100)
    nodes = [
        _node("a", 0.9, capacity=capacity),
        _node("b", 0.1, capacity=capacity),
    ]
    nodes[0].rooms = 2
    picked = select_node(nodes, "concentrated")
    assert picked is not None
    assert picked.name == "b"


def test_compute_load_uses_capacity() -> None:
    status = SFUStatus(
        name="a",
        rooms=5,
        participants=50,
        publishers=20,
        capacity=NodeCapacity(rooms=10, participants=100, publishers=50),
    )
    load, kind = _compute_load(status)
    assert load == 0.5
    assert kind in {"room", "participant"}
