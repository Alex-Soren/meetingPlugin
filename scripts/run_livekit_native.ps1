# 本机原生 LiveKit（推荐本地调试）
#
# 为什么：Docker Desktop 的 UDP 是用户态转发，媒体画质/延迟会打折；
# 原生进程走 Windows 网络栈，接近旧 demo 的体验。
#
# 前置：
#   1) 下载官方 Windows 二进制并解压到 %LOCALAPPDATA%\meetingPlugin\livekit\
#      https://github.com/livekit/livekit/releases/download/v1.13.11/livekit_1.13.11_windows_amd64.zip
#   2) postgres/redis 仍用 deploy/local/docker-compose.local.yml 启动
#   3) 停掉 compose 里的 livekit：docker compose ... stop livekit
#
# 用法：
#   powershell -File scripts/run_livekit_native.ps1
#   可选显式指定 IP：-NodeIp 192.168.20.97

param(
    [string]$NodeIp = ""
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$tools = Join-Path $env:LOCALAPPDATA "meetingPlugin\livekit"
$exe = Join-Path $tools "livekit-server.exe"

if (-not (Test-Path -LiteralPath $exe)) {
    throw "missing $exe; download livekit_1.13.11_windows_amd64.zip first"
}

if (-not $NodeIp) {
    $NodeIp = (Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -ne $null } |
        Select-Object -First 1).IPv4Address.IPAddress
}

if (-not $NodeIp) {
    throw "cannot detect LAN IP; pass -NodeIp <ip>"
}

$src = Join-Path $root "deploy\livekit.yaml"
$dst = Join-Path $root "deploy\livekit.native.yaml"

(Get-Content -LiteralPath $src -Raw) `
    -replace "address: redis:6379", "address: 127.0.0.1:56379" `
    -replace "http://host.docker.internal:18000", "http://127.0.0.1:18000" `
    -replace 'node_ip: ""', "node_ip: `"$NodeIp`"" |
    Set-Content -LiteralPath $dst -Encoding UTF8

Write-Host "native config: $dst (node_ip=$NodeIp)"
Write-Host "starting: $exe"
& $exe --config $dst
