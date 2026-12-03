#!/usr/bin/env bash
# 将 .ai/skills 同步到各 agent 端：
#   Windows（Git Bash/MSYS）用 PowerShell Junction（免管理员）；
#   macOS/Linux 用软链。
# 链接不入库（.gitignore 已排除）；改技能内容实时生效，新增 agent 端时改 AGENTS 数组重跑。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$ROOT/.ai/skills"
AGENTS=(.zcode .claude .opencode)

if [ ! -d "$SRC" ]; then
  echo "missing source: $SRC" >&2
  exit 1
fi

case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    WIN_SRC="$(cygpath -w "$SRC")"
    for a in "${AGENTS[@]}"; do
      mkdir -p "$ROOT/$a"
      DST="$ROOT/$a/skills"
      WIN_DST="$(cygpath -w "$DST")"
      powershell.exe -NoProfile -Command "
        if (Test-Path -LiteralPath '$WIN_DST') { Remove-Item -LiteralPath '$WIN_DST' -Recurse -Force }
        New-Item -ItemType Junction -Path '$WIN_DST' -Target '$WIN_SRC' | Out-Null
      "
      echo "junction: $a/skills -> .ai/skills"
    done
    ;;
  *)
    for a in "${AGENTS[@]}"; do
      mkdir -p "$ROOT/$a"
      ln -sfn "$SRC" "$ROOT/$a/skills"
      echo "symlink: $a/skills -> .ai/skills"
    done
    ;;
esac

echo "done."
