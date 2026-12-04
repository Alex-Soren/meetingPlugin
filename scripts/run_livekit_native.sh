#!/usr/bin/env bash
# 原生 LiveKit 启动器（Linux / Windows Git Bash；macOS 官方无二进制，请用 Docker Desktop 或自行编译）
#
# 用法：
#   ./scripts/run_livekit_native.sh
#   ./scripts/run_livekit_native.sh --node-ip 192.168.1.100
#   ./scripts/run_livekit_native.sh --version 1.13.11 --udp-port 7882
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="1.13.11"
NODE_IP=""
REDIS="127.0.0.1:56379"
WEBHOOK="http://127.0.0.1:18000/mcs-api/sfu/webhook"
UDP_PORT="7882"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --node-ip) NODE_IP="$2"; shift 2 ;;
    --redis) REDIS="$2"; shift 2 ;;
    --webhook) WEBHOOK="$2"; shift 2 ;;
    --udp-port) UDP_PORT="$2"; shift 2 ;;
    *) echo "未知参数: $1" >&2; exit 1 ;;
  esac
done

UNAME_S="$(uname -s)"
case "$UNAME_S" in
  Linux)
    case "$(uname -m)" in
      x86_64|amd64) PLATFORM="linux-amd64" ;;
      aarch64|arm64) PLATFORM="linux-arm64" ;;
      armv7l|armv7*) PLATFORM="linux-armv7" ;;
      *) echo "不支持的架构: $(uname -m)" >&2; exit 1 ;;
    esac
    PYTHON="$ROOT/.venv/bin/python"
    [[ -x "$PYTHON" ]] || PYTHON="python3"
    BINARY="$ROOT/.runtime/livekit/$VERSION/$PLATFORM/livekit-server"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    case "$(uname -m)" in
      x86_64|amd64) PLATFORM="windows-amd64" ;;
      aarch64|arm64) PLATFORM="windows-arm64" ;;
      *) echo "不支持的架构: $(uname -m)" >&2; exit 1 ;;
    esac
    PYTHON="$ROOT/.venv/Scripts/python.exe"
    [[ -x "$PYTHON" ]] || PYTHON="python.exe"
    BINARY="$ROOT/.runtime/livekit/$VERSION/$PLATFORM/livekit-server.exe"
    ;;
  *)
    echo "当前系统不支持原生二进制：macOS 请用 Docker Desktop 或自行编译；Windows 请用 Git Bash 运行本脚本。" >&2
    exit 1
    ;;
esac

if [[ ! -x "$BINARY" ]]; then
  "$PYTHON" "$ROOT/scripts/fetch_livekit.py" --version "$VERSION" --platform "$PLATFORM"
fi

if [[ -z "$NODE_IP" ]]; then
  NODE_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
fi
if [[ -z "$NODE_IP" ]]; then
  echo "无法自动检测网卡 IP，请使用 --node-ip 指定客户端可达的宿主 IP（Git Bash 下必须显式传入）。" >&2
  exit 1
fi

NATIVE_CONFIG="$ROOT/deploy/livekit.native.yaml"
"$PYTHON" "$ROOT/scripts/render_livekit_config.py" \
  --node-ip "$NODE_IP" --redis "$REDIS" --webhook "$WEBHOOK" \
  --udp-port "$UDP_PORT" --output "$NATIVE_CONFIG"

echo "starting: $BINARY"
exec "$BINARY" --config "$NATIVE_CONFIG"
