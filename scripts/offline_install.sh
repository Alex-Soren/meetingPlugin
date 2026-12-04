#!/usr/bin/env bash
# 离线包安装器（Linux/macOS）：校验、解压源码、安装 LiveKit 二进制、导入 Docker 镜像。
set -euo pipefail

BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${1:-$PWD/meetingPlugin}"
DOCKER="${DOCKER:-docker}"

echo "bundle: $BUNDLE_DIR"
echo "app:    $APP_DIR"

if [[ -f "$BUNDLE_DIR/SHA256SUMS" ]]; then
  echo "校验文件完整性..."
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "$BUNDLE_DIR" && sha256sum -c SHA256SUMS)
  elif command -v shasum >/dev/null 2>&1; then
    (cd "$BUNDLE_DIR" && shasum -a 256 -c SHA256SUMS)
  else
    echo "警告：未找到 sha256sum/shasum，跳过完整性校验" >&2
  fi
fi

mkdir -p "$APP_DIR"
if [[ -f "$BUNDLE_DIR/source/meeting-plugin-src.tar.gz" ]]; then
  echo "解压源码到 $APP_DIR"
  tar -xzf "$BUNDLE_DIR/source/meeting-plugin-src.tar.gz" -C "$APP_DIR"
fi

if [[ -d "$BUNDLE_DIR/binaries/livekit" ]]; then
  echo "安装 LiveKit 二进制到 $APP_DIR/.runtime/livekit"
  mkdir -p "$APP_DIR/.runtime/livekit"
  cp -a "$BUNDLE_DIR/binaries/livekit/." "$APP_DIR/.runtime/livekit/"
fi

if [[ -d "$BUNDLE_DIR/images" ]] && compgen -G "$BUNDLE_DIR/images/*.tar" >/dev/null; then
  if ! command -v "$DOCKER" >/dev/null 2>&1; then
    echo "警告：未找到 Docker CLI，跳过镜像导入；可手动执行 docker load -i images/*.tar" >&2
  else
    for image in "$BUNDLE_DIR"/images/*.tar; do
      echo "导入镜像 $(basename "$image")"
      "$DOCKER" load -i "$image"
    done
  fi
fi

cat <<EOF

安装完成。
下一步：
  cd "$APP_DIR"
  docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis
  ./scripts/run_livekit_native.sh --node-ip <LAN-IP>
EOF
