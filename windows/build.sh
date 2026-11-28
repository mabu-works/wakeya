#!/usr/bin/env bash
# わけや for Windows - ビルド（Linux / この開発環境用）
# ロジックテストを実行してから publish し、成果物パスを表示する。
set -euo pipefail
cd "$(dirname "$0")"

DOTNET="${DOTNET:-$HOME/workspace/tools/dotnet/dotnet}"
export TMPDIR="${TMPDIR:-$HOME/workspace/.tmp-dotnet}"
mkdir -p "$TMPDIR"
export TAR_OPTIONS=--no-same-owner

RESTORE_SOURCES="${RESTORE_SOURCES:-$HOME/workspace/tools/nuget-local}"

echo "===== ロジックテスト ====="
"$DOTNET" run --project tests/WakeyaLogicTests.csproj -p:RestoreSources="$RESTORE_SOURCES"

echo "===== publish ====="
"$DOTNET" publish Wakeya.csproj -c Release -r win-x64 --self-contained true \
  -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true \
  -p:RestoreSources="$RESTORE_SOURCES" -o dist

echo "===== 完了 ====="
echo "成果物: $(pwd)/dist/Wakeya.exe"
ls -la dist/Wakeya.exe
