from __future__ import annotations

from meeting.schemas.sfu import SFUStatus
from meeting.services.scheduler import node_load, select_node


def _node(name: str, load: float, online: bool = True) -> SFUStatus:
    return SFUStatus(name=name, load=load, limit_load=load, online=online)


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
