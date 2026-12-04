# 新会话 / 新目录接手清单

本文件给“在新目录打开 ZCode/Claude Code 等编码代理、继续开发 meetingPlugin”使用。先读本页，再按 `CLAUDE.md` 的硬约束执行。

## 1. 先确认工作目录与仓库

- 正确工作目录：`meetingPlugin` 仓库根目录（与 `pyproject.toml`、`AGENTS.md`、`CLAUDE.md` 同级）。
- 远程仓库：`git@github.com:Alex-Soren/meetingPlugin.git`。
- 本仓库要求使用仓库级身份，不要依赖全局 git 配置：

```bash
git config --local user.name "Alex-Soren"
git config --local user.email "zf.offcl@gmail.com"
```

- 新目录如果是从 GitHub 新 clone 的，`AGENTS.md` 会自动指向 `CLAUDE.md`；如果是复制旧目录，确认没有把 `.git` 复制成指向旧路径。
- `.ai/skills` 已入库，但 `.zcode/.claude/.opencode/skills` 链接不入库；新 clone 后执行 `bash scripts/sync_agent_skills.sh` 恢复技能入口。

## 2. 不入库但本地必需的文件

以下内容被 `.gitignore` 排除，新 clone 不会带上；从旧目录迁移时请一起复制，或按说明重建：

| 路径 | 用途 | 新 clone 后处理 |
|---|---|---|
| `config.yaml` | MCS/worker 主配置 | `cp config_example.yaml config.yaml` 后改本机地址/密钥 |
| `deploy/dev/.env.dev` | compose 应用栈密钥 | `cp deploy/dev/.env.dev.example deploy/dev/.env.dev` |
| `.venv/` | 本机 Python 虚拟环境 | 按 README 用 Poetry 重建，或复制同机同路径的 `.venv` |
| `.runtime/livekit/` | 官方 LiveKit 二进制 | `python scripts/fetch_livekit.py --all` 或复制 |
| `models/` | FunASR/sherpa 模型缓存 | 重新下载或从旧目录复制 |
| `web/node_modules/` | 前端依赖 | `cd web && npm install` |
| `deploy/livekit.native.yaml` | 原生 LiveKit 本机配置 | 启动脚本自动生成，不复制 |
| `.meeting-dev-jwt-secret` | 开发环境 JWT 密钥 | 首次启动自动生成；复制旧文件可保留旧 host token |

注意：换目录后如果没有复制 `.meeting-dev-jwt-secret`，浏览器里保存的旧 host token 会因签名密钥变化而失效，需要重新创建/预约会议获取新 token。

## 3. 本地启动顺序（Windows 示例）

```bash
# 1) 只起 PostgreSQL / Redis（LiveKit 建议跑项目内原生二进制）
docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis

# 2) 下载并启动官方 LiveKit（NodeIp 用客户端可达的宿主 LAN IP）
.venv/Scripts/python.exe scripts/fetch_livekit.py
# PowerShell
powershell -File scripts/run_livekit_native.ps1 -NodeIp 192.168.20.97
# Git Bash（等价；前台直接看 SFU 日志）
./scripts/run_livekit_native.sh --node-ip 192.168.20.97

# 3) 迁移数据库
.venv/Scripts/alembic.exe -c meeting/db/alembic.ini upgrade head

# 4) MCS
.venv/Scripts/python.exe -m uvicorn meeting.main:app --host 0.0.0.0 --port 18000

# 5) STT worker（优先 Docker CUDA；GPU 不可用改 --profile ai-cpu）
docker compose --env-file deploy/dev/.env.dev \
  -f deploy/local/docker-compose.local.yml \
  -f deploy/local/docker-compose.stt-native.yml \
  --profile ai up -d --build stt-worker
# 本机进程兜底（CPU）：
# .venv/Scripts/python.exe -m meeting.worker

# 6) 前端
cd web
npm install
npm run dev        # http://127.0.0.1:8010
```

端口占用：MCS `18000`、worker `18090`、Vite `8010`、LiveKit 信令 `7880`、ICE-TCP `7881`、UDP `7882`、PostgreSQL `55432`、Redis `56379`。从旧目录切到新目录前，先停掉旧目录启动的同端口进程，否则会出现“新代码没生效”的假象。

摄像头/麦克风要求安全上下文：本机请用 `http://localhost:8010`；`http://<局域网IP>:8010` 下浏览器会禁用 `navigator.mediaDevices`，表现为 `Cannot read properties of undefined (reading 'getUserMedia')`。三种处理：

1. **本机调试（推荐）**：浏览器打开 `http://localhost:8010`。`localhost`/`127.0.0.1` 被浏览器视为安全上下文。
2. **桌面 Chromium 临时放行 LAN 地址**：
   - 打开 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`（Edge 为 `edge://flags/#unsafely-treat-insecure-origin-as-secure`）。
   - 在 “Insecure origins treated as secure” 输入框填入 `http://192.168.20.97:8010`，设置为 Enabled，重启浏览器。
   - 或带参数启动：`chrome.exe --unsafely-treat-insecure-origin-as-secure=http://192.168.20.97:8010`。
   - 只影响本机 Chromium；手机/其他设备无效，生产环境不要使用。若新版 Chrome 已移除该 flag 页面，直接用启动参数。
3. **局域网/手机正式使用**：前端 HTTPS + LiveKit `wss`（用 nginx 终结 TLS，`/rtc` 反代到 LiveKit）；HTTP 页面直接连 `ws://` 只适合本地 dev。

切换 `localhost` 与 LAN 地址会切到不同的 localStorage，旧 host token 不会带过去，需要重新建房或重新预约。

## 4. 配置与密钥注意事项

- `config.yaml` 的 `livekit.api_secret` 必须与 `deploy/livekit.yaml` 的 `keys.devkey` 一致；原生脚本生成的 `deploy/livekit.native.yaml` 也使用同一密钥。
- 跨机/容器部署 STT 时，MCS 与 worker 的 `stt.worker_token` / `MEETING_STT_WORKER_TOKEN` 必须一致；本机默认 worker 只监听 `127.0.0.1`。
- `public_ws_url` 是浏览器实际连接的地址，不带 `/rtc`（`livekit-client` 会自行追加）。本机留空回退 `ws_url`；经网关时填 `ws://域名` 或 `wss://域名`。
- `room.auto_create` 必须保持 `false`，房间只能由 MCS 创建。
- 生产/多实例必须设置 `MEETING_JWT_SECRET`；dev 下留空会生成并复用 `.meeting-dev-jwt-secret`。
- 不要把 `config.yaml`、`deploy/dev/.env.dev`、`.meeting-dev-jwt-secret`、真实密钥提交到仓库。

## 5. 鉴权模型速查

| 凭证 | 来源 | 用途 |
|---|---|---|
| 房间会话 token | `fastRoom` / `joinRoom` 返回 | 会控、成员、字幕、纪要接口，Bearer 传递 |
| host token | `fastRoom` / `scheduleRoom` 返回 | 创建者以主持人身份入会、修改/取消预约；`refreshHostToken` 可换发 |
| admin JWT | `/mcs-api/auth/token`（admin 账号） | SFU 注册/心跳/节点/drain |
| worker token | 配置 `stt.worker_token` | MCS → STT worker 控制面 |

会控接口不再信任请求体里的 `user_id`，以 token subject 为准。

## 6. 回归门禁

```bash
.venv/Scripts/python.exe -m ruff check .
.venv/Scripts/python.exe -m ruff format --check .
.venv/Scripts/python.exe -m mypy meeting
.venv/Scripts/python.exe -m pytest -q
cd web && npm run typecheck && npm run build
```

接口变更后：

```bash
.venv/Scripts/meeting.exe export-openapi
cd web && npx openapi-typescript ../contracts/openapi.yaml -o src/api/schema.d.ts
```

`pre-commit` 的 mypy 钩子当前用 `poetry run mypy meeting`；如果本机没有 `poetry` 在 PATH，手动执行上面的 venv 命令，或用 `git commit --no-verify` 并在提交说明中注明已手动跑门禁。

## 7. 先看哪些文档

- `CLAUDE.md`：硬约束、架构地图、命令、提交/验收规则。
- `docs/architecture.md`：组件边界与数据流。
- `docs/constraints/security.md`、`docs/constraints/api.md`：鉴权与契约。
- `docs/modules/mcs/design.md`、`docs/modules/stt/design.md`、`docs/modules/web/design.md`：模块设计。
- `docs/modules/*/acceptance.md`：模块验收判据与交付记录。
- `docs/modules/deploy/`：compose、原生 LiveKit、K8s、离线包。
- `docs/changelog.md`：最近变更与遗留。

## 8. 当前已知限制

- 会控权限在客户端收口 + 服务端校验开关，尚未撤销已发布轨道的 LiveKit publish 权限。
- STT CUDA 镜像已在 Docker Desktop + RTX 5060 验证（torch 2.11.0+cu128）；CPU 镜像 `stt-worker-cpu` 尚未构建验证。GPU 容器内 ASR+标点模型约占 7.2GB 显存，8GB 卡仅适合单 worker。
- K8s 清单未在真实集群 apply；Ingress 的 `/rtc` 需要实际验证 WebSocket 与多 SFU 路由。
- 离线包镜像架构必须与目标机一致；STT 模型需要预置或首次联网下载。
- 双浏览器主持人转交、断线退出、屏幕共享音频仍建议人工回归。
