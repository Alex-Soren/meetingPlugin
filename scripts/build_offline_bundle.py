#!/usr/bin/env python3
"""构建 meetingPlugin 离线部署包：源码 + LiveKit 二进制 + Docker 镜像 + 安装器。"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import tarfile
import tomllib
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_IMAGES = [
    "livekit/livekit-server:v1.13.11",
    "postgres:16-alpine",
    "redis:7-alpine",
]
APP_IMAGES = [
    "meeting-plugin/mcs:latest",
    "meeting-plugin/stt:latest",
    "meeting-plugin/web:latest",
]
EXCLUDED_DIRS = {
    ".git",
    ".venv",
    "node_modules",
    "dist",
    "models",
    ".runtime",
    "logs",
    "local_storage",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
}
EXCLUDED_FILES = {"config.yaml", "deploy/livekit.native.yaml", "deploy/dev/.env.dev"}
EXCLUDED_PREFIXES = (
    "web/public/track-processors/0.10.14/",
    "web/dist/",
)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def project_version() -> str:
    with (ROOT / "pyproject.toml").open("rb") as handle:
        data = tomllib.load(handle)
    return str(data.get("project", {}).get("version", "0.0.0"))


def find_docker(explicit: str | None) -> str:
    if explicit:
        return explicit
    for name in ("docker",):
        found = shutil.which(name)
        if found:
            return found
    if sys.platform == "win32":
        candidate = (
            Path.home() / "AppData" / "Local" / "Programs" / "DockerDesktop" / "resources" / "bin" / "docker.exe"
        )
        if candidate.exists():
            return str(candidate)
    raise SystemExit("未找到 Docker CLI；请安装 Docker 或用 --docker 指定路径")


def run_docker(docker: str, *args: str) -> None:
    print("+ docker " + " ".join(args))
    result = subprocess.run([docker, *args], text=True, capture_output=True)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise SystemExit(f"Docker 命令失败：docker {' '.join(args)}\n{detail}")


def ensure_image(docker: str, image: str, pull: bool) -> None:
    result = subprocess.run([docker, "image", "inspect", image], text=True, capture_output=True)
    if result.returncode == 0:
        return
    if not pull:
        raise SystemExit(f"缺少镜像 {image}；请先构建/拉取，或加 --pull")
    run_docker(docker, "pull", image)


def safe_image_name(image: str) -> str:
    return image.replace("/", "_").replace(":", "_").replace("@", "_") + ".tar"


def build_source_tar(target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(target, "w:gz") as archive:
        for path in ROOT.rglob("*"):
            if not path.is_file():
                continue
            relative = path.relative_to(ROOT)
            parts = set(relative.parts)
            if parts & EXCLUDED_DIRS:
                continue
            relative_posix = relative.as_posix()
            if relative_posix in EXCLUDED_FILES:
                continue
            if relative_posix.startswith(EXCLUDED_PREFIXES):
                continue
            archive.add(path, arcname=relative_posix, recursive=False)


def copy_binaries(output: Path, livekit_version: str) -> list[dict[str, object]]:
    source = ROOT / ".runtime" / "livekit" / livekit_version
    if not source.is_dir():
        raise SystemExit(f"缺少 LiveKit 二进制：{source}；请先运行 python scripts/fetch_livekit.py --all")
    destination = output / "binaries" / "livekit" / livekit_version
    shutil.copytree(source, destination)
    result: list[dict[str, object]] = []
    for path in sorted(destination.rglob("livekit-server*")):
        if path.is_file():
            result.append(
                {
                    "path": path.relative_to(output).as_posix(),
                    "platform": path.parent.name,
                    "size": path.stat().st_size,
                    "sha256": sha256(path),
                }
            )
    return result


def copy_images(output: Path, docker: str, images: list[str], pull: bool) -> list[dict[str, object]]:
    image_dir = output / "images"
    image_dir.mkdir(parents=True, exist_ok=True)
    result: list[dict[str, object]] = []
    for image in images:
        ensure_image(docker, image, pull)
        filename = safe_image_name(image)
        target = image_dir / filename
        run_docker(docker, "save", "-o", str(target), image)
        result.append({"image": image, "path": target.relative_to(output).as_posix(), "size": target.stat().st_size})
    return result


def write_sums(output: Path) -> None:
    lines: list[str] = []
    for path in sorted(output.rglob("*")):
        if not path.is_file() or path.name == "SHA256SUMS":
            continue
        relative = path.relative_to(output).as_posix()
        lines.append(f"{sha256(path)}  {relative}")
    (output / "SHA256SUMS").write_bytes(("\n".join(lines) + "\n").encode("utf-8"))


def main() -> None:
    parser = argparse.ArgumentParser(description="构建 meetingPlugin 离线部署包")
    parser.add_argument("--output", type=Path, help="输出目录；默认 dist/offline/meeting-plugin-<version>")
    parser.add_argument("--livekit-version", default="1.13.11", help="LiveKit 二进制版本")
    parser.add_argument("--image", action="append", default=[], help="额外 Docker 镜像，可重复")
    parser.add_argument("--app-images", action="store_true", help="加入 meeting-plugin/{mcs,stt,web}:latest")
    parser.add_argument("--with-ollama", action="store_true", help="加入 ollama/ollama:latest")
    parser.add_argument("--pull", action="store_true", help="镜像缺失时自动 docker pull")
    parser.add_argument("--docker", help="Docker CLI 路径")
    parser.add_argument("--skip-images", action="store_true", help="不打包 Docker 镜像")
    parser.add_argument("--skip-binaries", action="store_true", help="不打包 LiveKit 二进制")
    parser.add_argument("--no-source", action="store_true", help="不打包项目源码")
    parser.add_argument("--force", action="store_true", help="输出目录已存在时删除重建")
    args = parser.parse_args()

    version = project_version()
    output = (args.output or ROOT / "dist" / "offline" / f"meeting-plugin-{version}").resolve()
    # --force 会递归删除输出目录；禁止把项目根目录或其祖先作为输出。
    if output == ROOT or ROOT.is_relative_to(output):
        raise SystemExit(f"拒绝使用项目根目录或其上级作为输出目录：{output}")
    if output.exists():
        if not args.force:
            raise SystemExit(f"输出目录已存在：{output}；使用 --force 覆盖")
        shutil.rmtree(output)
    output.mkdir(parents=True)

    if args.skip_images and (args.image or args.app_images or args.with_ollama):
        print("警告：--skip-images 已设置，--image/--app-images/--with-ollama 将被忽略", file=sys.stderr)

    images = [] if args.skip_images else list(DEFAULT_IMAGES)
    if not args.skip_images:
        if args.with_ollama:
            images.append("ollama/ollama:latest")
        if args.app_images:
            images.extend(APP_IMAGES)
        images.extend(args.image or [])
    images = list(dict.fromkeys(images))

    manifest: dict[str, object] = {
        "bundle": "meetingPlugin-offline",
        "project_version": version,
        "livekit_version": args.livekit_version,
        "created_at": datetime.now(UTC).isoformat(),
        "images": [],
        "binaries": [],
        "source": None,
    }

    if not args.skip_binaries:
        manifest["binaries"] = copy_binaries(output, args.livekit_version)

    if images:
        docker = find_docker(args.docker)
        manifest["images"] = copy_images(output, docker, images, args.pull)

    if not args.no_source:
        source = output / "source" / "meeting-plugin-src.tar.gz"
        print(f"打包源码：{source}")
        build_source_tar(source)
        manifest["source"] = source.relative_to(output).as_posix()

    shutil.copy2(ROOT / "scripts" / "offline_install.sh", output / "install_offline.sh")
    shutil.copy2(ROOT / "scripts" / "offline_install.ps1", output / "install_offline.ps1")
    (output / "install_offline.sh").chmod(0o755)
    shutil.copy2(ROOT / "docs" / "modules" / "deploy" / "offline-bundle.md", output / "README.md")

    manifest_path = output / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_sums(output)

    total = sum(path.stat().st_size for path in output.rglob("*") if path.is_file())
    print(f"离线包完成：{output}")
    print(f"文件数：{sum(1 for path in output.rglob('*') if path.is_file())}，大小：{total / 1024 / 1024:.1f} MiB")
    print(f"校验文件：{output / 'SHA256SUMS'}")


if __name__ == "__main__":
    main()
