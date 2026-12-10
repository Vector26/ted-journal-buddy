#!/usr/bin/env bash
# Python tests, then TypeScript tests on Node >= 22.18 against the installed pi.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PI_PKG="$(dirname "$(dirname "$(readlink -f "$(command -v pi)")")")"
NODE="$(bash "$ROOT/scripts/node22.sh")"
mkdir -p "$ROOT/node_modules/@mariozechner"
ln -sfn "$PI_PKG" "$ROOT/node_modules/@mariozechner/pi-coding-agent"
ln -sfn "$PI_PKG/node_modules/@mariozechner/pi-ai" "$ROOT/node_modules/@mariozechner/pi-ai"
cd "$ROOT"
python3 -m pytest -q tests
exec "$NODE" --no-warnings --test tests/*.test.ts
