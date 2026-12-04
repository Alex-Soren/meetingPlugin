#!/usr/bin/env python3
"""由 deploy/livekit.yaml 生成原生 LiveKit 运行时配置。"""

from __future__ import annotations

import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    parser = argparse.ArgumentParser(description="生成原生 LiveKit 配置")
    parser.add_argument("--node-ip", required=True, help="客户端可达的宿主 IP")
    parser.add_argument("--redis", default="127.0.0.1:56379", help="Redis 地址")
    parser.add_argument("--webhook", default="http://127.0.0.1:18000/mcs-api/sfu/webhook", help="MCS webhook URL")
    parser.add_argument("--udp-port", type=int, default=7882, help="RTC UDP mux 端口")
    parser.add_argument("--template", type=Path, default=ROOT / "deploy" / "livekit.yaml")
    parser.add_argument("--output", type=Path, default=ROOT / "deploy" / "livekit.native.yaml")
    args = parser.parse_args()

    text = args.template.read_text(encoding="utf-8")
    text = text.replace('node_ip: ""', f'node_ip: "{args.node_ip}"')
    text = text.replace("address: redis:6379", f"address: {args.redis}")
    text = text.replace("http://host.docker.internal:18000/mcs-api/sfu/webhook", args.webhook)
    text = text.replace("udp_port: 7882", f"udp_port: {args.udp_port}")

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(text, encoding="utf-8")
    print(f"native config: {args.output} (node_ip={args.node_ip}, udp={args.udp_port})")


if __name__ == "__main__":
    main()
