"""路由层鉴权回归：房间会话 token、host token、SFU 管理面、worker 控制面。"""

from __future__ import annotations

from types import SimpleNamespace

from fastapi.testclient import TestClient

from meeting.core import security
from meeting.worker import create_worker_app


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_room_control_requires_session_token(client: TestClient) -> None:
    resp = client.post("/mcs-api/room/closeRoom", json={"room_num": "123456", "user_id": "alice"})
    assert resp.status_code == 401
    assert resp.json()["success"] is False


def test_room_control_rejects_cross_room_token(client: TestClient) -> None:
    token = security.issue_room_token("alice", "123456")
    resp = client.post(
        "/mcs-api/room/closeRoom",
        json={"room_num": "654321", "user_id": "alice"},
        headers=_auth(token),
    )
    assert resp.status_code == 403
    assert "mismatch" in resp.json()["msg"]


def test_subtitle_and_summary_require_session_token(client: TestClient) -> None:
    assert client.post("/mcs-api/room/setSubtitle", json={"room_num": "123456", "enabled": True}).status_code == 401
    assert client.get("/mcs-api/room/summary?room_num=123456").status_code == 401
    assert client.get("/mcs-api/room/members?room_num=123456").status_code == 401


def test_scheduled_room_writes_require_host_token(client: TestClient) -> None:
    # 普通 session token 不能修改/取消预约，必须是 kind=host 的 token。
    session_token = security.issue_room_token("alice", "123456")
    resp = client.post(
        "/mcs-api/room/cancelScheduledRoom",
        json={"room_num": "123456", "user_id": "alice"},
        headers=_auth(session_token),
    )
    assert resp.status_code == 401
    assert "token type" in resp.json()["msg"]


def test_sfu_admin_endpoints_require_admin(client: TestClient) -> None:
    assert client.get("/mcs-api/sfu/nodes").status_code == 401

    member = security.issue_token("alice")
    resp = client.get("/mcs-api/sfu/nodes", headers=_auth(member))
    assert resp.status_code == 403
    assert "admin" in resp.json()["msg"]

    admin = security.issue_token("root", role="admin")
    resp = client.get("/mcs-api/sfu/nodes", headers=_auth(admin))
    assert resp.status_code == 200
    assert resp.json()["success"] is True


def test_worker_control_requires_worker_token(monkeypatch) -> None:
    settings = SimpleNamespace(stt=SimpleNamespace(worker_token="worker-secret"))
    monkeypatch.setattr("meeting.worker.get_settings", lambda: settings)
    worker = TestClient(create_worker_app())

    assert worker.get("/health").status_code == 200
    resp = worker.post("/v1/jobs", json={"room": "123456"})
    assert resp.status_code == 401

    resp = worker.post(
        "/v1/jobs",
        json={"room": "123456"},
        headers={"X-Worker-Token": "worker-secret"},
    )
    # 鉴权通过后才会进入参数校验，不应再是 401。
    assert resp.status_code != 401


def test_worker_health_open_without_token() -> None:
    worker = TestClient(create_worker_app())
    assert worker.get("/health").status_code == 200
