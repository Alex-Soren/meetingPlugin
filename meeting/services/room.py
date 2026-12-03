"""会议业务服务（阶段 2 落地）：一房一 SFU 的创建/入会/结束/恢复。

- 创建：选号 → 选节点（scheduler）→ 官方 RoomService.CreateRoom → 落库。
- 入会：校验密码/主持人 → 用官方 SDK 签发 token → 返回 JoinInfo。
- 结束：DeleteRoom → 清运行时 → 落库 status=2 → 触发纪要（阶段 5）。
"""

from __future__ import annotations


class RoomService:
    """阶段 2 实现。保留类作为分层锚点，避免 api 层直连 db。"""
