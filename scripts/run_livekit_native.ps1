# 本机原生 LiveKit（推荐 Windows 调试）
#
# 为什么：Docker Desktop 的 UDP 是用户态转发，媒体画质/延迟会打折；
# 原生进程走宿主网络栈，避免 Docker Desktop 的 UDP NAT。
#
# 用法：
#   powershell -File scripts/run_livekit_native.ps1
#   powershell -File scripts/run_livekit_native.ps1 -NodeIp 192.168.1.100
#   powershell -File scripts/run_livekit_native.ps1 -Version 1.13.11 -UdpPort 7882
#
# 二进制默认下载到项目 .runtime/livekit/<version>/windows-<arch>/（不入库）。

param(
    [string]$NodeIp = "",
    [string]$Version = "1.13.11",
    [string]$Redis = "127.0.0.1:56379",
    [string]$Webhook = "http://127.0.0.1:18000/mcs-api/sfu/webhook",
    [int]$UdpPort = 7882,
    [switch]$ForceFetch
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    $python = "python"
}

$arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "windows-arm64" } else { "windows-amd64" }
$binary = Join-Path $root ".runtime\livekit\$Version\$arch\livekit-server.exe"

if (-not (Test-Path -LiteralPath $binary) -or $ForceFetch) {
    & $python (Join-Path $root "scripts\fetch_livekit.py") --version $Version --platform $arch
    if ($LASTEXITCODE -ne 0) { throw "下载 LiveKit 失败" }
}

if (-not (Test-Path -LiteralPath $binary)) {
    throw "missing $binary; run scripts/fetch_livekit.py --version $Version --platform $arch"
}

if (-not $NodeIp) {
    $NodeIp = (Get-NetIPConfiguration |
        Where-Object { $_.IPv4DefaultGateway -ne $null } |
        Select-Object -First 1).IPv4Address.IPAddress
}

if (-not $NodeIp) {
    throw "cannot detect LAN IP; pass -NodeIp <ip>"
}

$nativeConfig = Join-Path $root "deploy\livekit.native.yaml"
& $python (Join-Path $root "scripts\render_livekit_config.py") `
    --node-ip $NodeIp --redis $Redis --webhook $Webhook --udp-port $UdpPort `
    --output $nativeConfig
if ($LASTEXITCODE -ne 0) { throw "生成 LiveKit 配置失败" }

Write-Host "starting: $binary"
& $binary --config $nativeConfig
