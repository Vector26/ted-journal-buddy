#!/usr/bin/env bash
# Live check of the teardown scenarios against your configured model. Scratch state only. Usage: bash eval/teardown.sh [name-filter]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${TED_ENV:-$HOME/.config/ted/env}"
# Same plain KEY=value reader as bin/ted (the file is not a shell script: values may contain spaces and apostrophes).
if [ -f "$ENV_FILE" ]; then
  while IFS="=" read -r k v; do
    case "$k" in ""|\#*) continue ;; esac
    [ -n "${!k+x}" ] || export "$k=$v"
  done < "$ENV_FILE"
fi
export TED_STATE="$(mktemp -d)" TED_LIFE_ROOT=""
exec "$(bash "$ROOT/scripts/node22.sh")" --no-warnings "$ROOT/eval/teardown.ts" "$@"
