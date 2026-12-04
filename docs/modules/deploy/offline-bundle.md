# 离线部署包

## 1. 用途

把一次部署需要的项目源码、LiveKit 官方二进制、Docker 镜像和安装脚本打成一个离线目录，拷到无外网的目标机后直接导入。

## 2. 构建

在联网的构建机上：

```bash
# 下载 LiveKit 全部官方平台二进制（已下载可跳过）
python scripts/fetch_livekit.py --all

# 可选：先构建应用镜像
docker build -t meeting-plugin/mcs:latest .
docker build -t meeting-plugin/stt:latest -f Dockerfile.stt .
docker build -t meeting-plugin/web:latest web/

# 打离线包（默认官方基础镜像 + 全部 LiveKit 二进制 + 源码）
python scripts/build_offline_bundle.py --app-images

# 只打基础镜像，不含应用镜像
python scripts/build_offline_bundle.py

# 额外加入自定义镜像
python scripts/build_offline_bundle.py --image my-registry/meeting-plugin-mcs:1.0
```

输出：

```text
dist/offline/meeting-plugin-<version>/
├── manifest.json
├── SHA256SUMS
├── README.md
├── install_offline.sh
├── install_offline.ps1
├── images/*.tar
├── binaries/livekit/<version>/<platform>/
└── source/meeting-plugin-src.tar.gz
```

默认镜像：

- `livekit/livekit-server:v1.13.11`
- `postgres:16-alpine`
- `redis:7-alpine`

可选镜像：

- `--with-ollama`：`ollama/ollama:latest`（体积较大；不需要 AI 纪要时不要加）
- `--app-images`：
  - `meeting-plugin/mcs:latest`
  - `meeting-plugin/stt:latest`
  - `meeting-plugin/web:latest`

应用镜像必须在构建机上提前构建；脚本不会隐式构建，避免把不完整镜像带进离线包。镜像架构必须与目标机一致（例如在 amd64 构建机打包、部署到 arm64 节点会无法启动）；需要多架构时请在构建机用 `docker buildx --platform` 分别构建并各打一份包。LiveKit 二进制包含官方全部平台，目标机脚本会按平台选择。

## 3. 目标机安装

Linux：

```bash
tar -xzf meeting-plugin-offline-*.tar.gz   # 如果打了压缩包
./install_offline.sh /opt/meetingPlugin
```

Windows：

```powershell
powershell -File install_offline.ps1 -AppDir C:\meetingPlugin
```

安装脚本会：

1. 按 `SHA256SUMS` 校验所有文件
2. 解压源码到目标目录
3. 把 LiveKit 二进制复制到 `<app>/.runtime/livekit`
4. 执行 `docker load -i images/*.tar`

## 4. 启动

离线目标机不需要外网：

```bash
cd /opt/meetingPlugin

# 依赖组件
docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis

# Windows/macOS 原生 LiveKit（推荐）
powershell -File scripts/run_livekit_native.ps1 -NodeIp <LAN-IP>
# Linux 原生
./scripts/run_livekit_native.sh --node-ip <LAN-IP>
```

应用镜像方式：

```bash
docker compose -f deploy/local/docker-compose.local.yml --profile app up -d
```

K8s/containerd 环境用 `ctr -n k8s.io images import images/*.tar` 导入镜像，再 `kubectl apply -f deploy/k8s/`。

## 5. 注意

- LiveKit 二进制按平台分目录；安装脚本会把全部平台复制进 `.runtime`，目标机启动器会自动选当前平台。
- 离线包默认不包含 Python 虚拟环境和 npm 依赖；使用应用镜像部署时无需联网，直接跑容器即可。
- `SHA256SUMS` 是包完整性校验，不要手工改动；构建脚本会在生成后重新计算。
- 离线包体积主要由镜像决定，`--skip-images` 可只生成源码+二进制包。
