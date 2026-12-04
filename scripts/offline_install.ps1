# 离线包安装器（Windows）：校验、解压源码、安装 LiveKit 二进制、导入 Docker 镜像。

param(
    [string]$AppDir = (Join-Path (Get-Location) "meetingPlugin"),
    [string]$Docker = "docker"
)

$ErrorActionPreference = "Stop"
$BundleDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "bundle: $BundleDir"
Write-Host "app:    $AppDir"

$sums = Join-Path $BundleDir "SHA256SUMS"
if (Test-Path -LiteralPath $sums) {
    Write-Host "校验文件完整性..."
    foreach ($line in Get-Content -LiteralPath $sums) {
        if (-not $line.Trim()) { continue }
        $parts = $line -split '\s+', 2
        if ($parts.Count -ne 2) { continue }
        $expected = $parts[0].ToLowerInvariant()
        $relative = $parts[1].TrimStart('*')
        $file = Join-Path $BundleDir $relative
        if (-not (Test-Path -LiteralPath $file)) {
            throw "缺少文件: $relative"
        }
        $actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $expected) {
            throw "校验失败: $relative`n期望 $expected`n实际 $actual"
        }
    }
}

New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
$source = Join-Path $BundleDir "source\meeting-plugin-src.tar.gz"
if (Test-Path -LiteralPath $source) {
    Write-Host "解压源码到 $AppDir"
    tar -xzf $source -C $AppDir
    if ($LASTEXITCODE -ne 0) { throw "解压源码失败" }
}

$binaries = Join-Path $BundleDir "binaries\livekit"
if (Test-Path -LiteralPath $binaries) {
    Write-Host "安装 LiveKit 二进制到 $AppDir\.runtime\livekit"
    $runtimeDir = Join-Path $AppDir ".runtime\livekit"
    New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
    Copy-Item -Path (Join-Path $binaries "*") -Destination $runtimeDir -Recurse -Force
}

$images = Get-ChildItem -LiteralPath (Join-Path $BundleDir "images") -Filter "*.tar" -ErrorAction SilentlyContinue
if ($images) {
    $dockerCommand = Get-Command $Docker -ErrorAction SilentlyContinue
    if (-not $dockerCommand) {
        Write-Warning "未找到 Docker CLI，跳过镜像导入；可手动执行 docker load -i images\*.tar"
    } else {
        foreach ($image in $images) {
            Write-Host "导入镜像 $($image.Name)"
            & $Docker load -i $image.FullName
            if ($LASTEXITCODE -ne 0) { throw "镜像导入失败: $($image.Name)" }
        }
    }
}

Write-Host @"

安装完成。
下一步：
  cd $AppDir
  docker compose -f deploy/local/docker-compose.local.yml up -d postgres redis
  powershell -File scripts/run_livekit_native.ps1 -NodeIp <LAN-IP>
"@
