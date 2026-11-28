#!/usr/bin/env bash
# わけや - 一括ビルド（Web のテスト＋Windows 版のビルド）
set -euo pipefail
cd "$(dirname "$0")"

echo "===== Web テスト ====="
npm test

echo "===== Windows 版ビルド ====="
./windows/build.sh

echo "===== 完了 ====="
echo "成果物: $(pwd)/windows/dist/Wakeya.exe"
