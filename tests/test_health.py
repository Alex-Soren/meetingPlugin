from __future__ import annotations

from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "mcs"


def test_openapi_contains_contract(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    paths = spec["paths"]
    assert "/health" in paths
    assert "/mcs-api/room/fastRoom" in paths
    assert "/mcs-api/room/joinRoom" in paths
    assert "/mcs-api/room/setSubtitle" in paths
    assert "/mcs-api/room/summary" in paths
    assert "/mcs-api/sfu/heartbeat" in paths


def test_room_stub_returns_501(client: TestClient) -> None:
    resp = client.post("/mcs-api/room/fastRoom", json={"name": "demo"})
    assert resp.status_code == 501
    body = resp.json()
    assert body["success"] is False
    assert body["code"] == 501
