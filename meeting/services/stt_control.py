"""字幕控制服务（阶段 5 落地）：主持人校验 → 写房间 metadata → 启停 STT worker。"""

from __future__ import annotations


class STTControlService:
    """阶段 5 实现：MCS 是字幕/纪要的唯一控制入口，浏览器不直连 STT。"""
