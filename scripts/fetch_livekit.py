#!/usr/bin/env python3
"""下载官方 LiveKit Server 二进制到项目内 .runtime 目录（不入库）。

官方 release 只提供 Windows/Linux 构建；macOS 请使用 Docker Desktop 或自行编译。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import ssl
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

DEFAULT_VERSION = "1.13.11"
DEFAULT_DEST = Path(__file__).resolve().parent.parent / ".runtime" / "livekit"

ASSETS: dict[str, str] = {
    "windows-amd64": "livekit_{version}_windows_amd64.zip",
    "windows-arm64": "livekit_{version}_windows_arm64.zip",
    "linux-amd64": "livekit_{version}_linux_amd64.tar.gz",
    "linux-arm64": "livekit_{version}_linux_arm64.tar.gz",
    "linux-armv7": "livekit_{version}_linux_armv7.tar.gz",
}


def detect_platform() -> str:
    system = platform.system().lower()
    machine = platform.machine().lower()
    if system == "windows":
        if machine in {"amd64", "x86_64"}:
            return "windows-amd64"
        if machine in {"arm64", "aarch64"}:
            return "windows-arm64"
    elif system == "linux":
        if machine in {"x86_64", "amd64"}:
            return "linux-amd64"
        if machine in {"aarch64", "arm64"}:
            return "linux-arm64"
        if machine.startswith("armv7"):
            return "linux-armv7"
    raise SystemExit(f"当前平台不支持官方 LiveKit 二进制: {system}/{machine}；macOS 请使用 Docker Desktop 或自行编译。")


def _request(url: str) -> urllib.request.Request:
    return urllib.request.Request(url, headers={"User-Agent": "meetingPlugin-livekit-fetch/1.0"})


def download(url: str, output: Path) -> str:
    digest = hashlib.sha256()
    output.parent.mkdir(parents=True, exist_ok=True)
    context = ssl.create_default_context()
    print(f"下载 {url}")
    with urllib.request.urlopen(_request(url), timeout=120, context=context) as response:
        with output.open("wb") as handle:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                handle.write(chunk)
                digest.update(chunk)
    return digest.hexdigest()


def fetch_checksums(version: str) -> dict[str, str]:
    url = f"https://github.com/livekit/livekit/releases/download/v{version}/checksums.txt"
    try:
        with urllib.request.urlopen(_request(url), timeout=30, context=ssl.create_default_context()) as response:
            text = response.read().decode("utf-8")
    except (urllib.error.URLError, TimeoutError) as exc:
        print(f"警告：无法获取 checksums.txt（{exc}），将只记录本地 SHA256")
        return {}
    result: dict[str, str] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) >= 2 and len(parts[0]) == 64:
            result[parts[-1].lstrip("*")] = parts[0].lower()
    return result


def extract_binary(archive: Path, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    if archive.suffix.lower() == ".zip":
        with zipfile.ZipFile(archive) as package:
            member = next(
                (name for name in package.namelist() if Path(name).name in {"livekit-server.exe", "livekit-server"}),
                None,
            )
            if member is None:
                raise SystemExit(f"压缩包中未找到 livekit-server: {archive}")
            destination.write_bytes(package.read(member))
    else:
        with tarfile.open(archive, "r:gz") as package:
            member = next(
                (item for item in package.getmembers() if Path(item.name).name == "livekit-server"),
                None,
            )
            if member is None:
                raise SystemExit(f"压缩包中未找到 livekit-server: {archive}")
            source = package.extractfile(member)
            if source is None:
                raise SystemExit(f"无法读取压缩包成员: {member.name}")
            destination.write_bytes(source.read())
    if platform.system().lower() != "windows":
        destination.chmod(0o755)


def download_platform(version: str, key: str, dest: Path, checksums: dict[str, str], force: bool) -> Path:
    if key not in ASSETS:
        raise SystemExit(f"未知平台 {key}，可选：{', '.join(ASSETS)}")
    binary_name = "livekit-server.exe" if key.startswith("windows") else "livekit-server"
    target = dest / version / key / binary_name
    if target.exists() and not force:
        print(f"已存在，跳过：{target}")
        return target

    asset = ASSETS[key].format(version=version)
    url = f"https://github.com/livekit/livekit/releases/download/v{version}/{asset}"
    with tempfile.TemporaryDirectory(prefix="livekit-fetch-") as temp:
        archive = Path(temp) / asset
        sha256 = download(url, archive)
        expected = checksums.get(asset)
        if expected and expected != sha256:
            raise SystemExit(f"校验失败：{asset}\n期望 {expected}\n实际 {sha256}")
        if expected:
            print(f"校验通过：{asset}")
        else:
            print(f"未提供校验值，记录本地 SHA256：{sha256}")
        extract_binary(archive, target)

    manifest = {
        "version": version,
        "platform": key,
        "asset": asset,
        "sha256": sha256,
        "source": url,
    }
    (target.parent / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"已就绪：{target}")
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description="下载官方 LiveKit Server 二进制到项目 .runtime 目录")
    parser.add_argument("--version", default=DEFAULT_VERSION, help=f"LiveKit 版本，默认 {DEFAULT_VERSION}")
    parser.add_argument(
        "--platform",
        choices=sorted(ASSETS),
        help="目标平台；省略时自动检测当前系统",
    )
    parser.add_argument("--all", action="store_true", help="下载官方 release 的全部平台")
    parser.add_argument("--dest", type=Path, default=DEFAULT_DEST, help="下载根目录，默认 .runtime/livekit")
    parser.add_argument("--force", action="store_true", help="已存在时重新下载")
    args = parser.parse_args()

    platforms = sorted(ASSETS) if args.all else [args.platform or detect_platform()]
    checksums = fetch_checksums(args.version)
    for key in platforms:
        download_platform(args.version, key, args.dest, checksums, args.force)
    print(f"LiveKit {args.version} 下载完成，目录：{args.dest / args.version}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("已取消", file=sys.stderr)
        raise SystemExit(130)
