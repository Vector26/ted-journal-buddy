#!/usr/bin/env bash
# One-step setup: puts `ted`, `ted-log` and `ted-mood` on your PATH, writes a settings file,
# and starts the hourly mood timer.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${BIN_DIR:-$HOME/.local/bin}"
mkdir -p "$BIN"
for c in ted ted-log ted-mood; do ln -sf "$ROOT/bin/$c" "$BIN/$c"; done
echo "commands linked into $BIN (make sure it is on your PATH)"

CONF="$HOME/.config/ted/env"
if [ ! -f "$CONF" ]; then
  mkdir -p "$(dirname "$CONF")"
  cat > "$CONF" <<'CFG'
# Ted's settings. Remove the # to use one.
# Any OpenAI-compatible chat endpoint works (llama.cpp, Ollama, vLLM, LM Studio...):
#TED_LLM_URL=http://127.0.0.1:8080/v1/chat/completions
# Some servers (Ollama, LM Studio) need a model name:
#TED_MODEL=llama3.1
# Save chats to an AppFlowy Journal instead of plain Markdown files (folder holding the apollo_life tools):
#TED_LIFE_ROOT=/path/to/appflowy-helper
# Do not save the chat automatically when you exit:
#TED_AUTOSAVE=0
CFG
  echo "settings file written: $CONF"
fi

UNITS="$HOME/.config/systemd/user"
if command -v systemctl >/dev/null && systemctl --user show-environment >/dev/null 2>&1; then
  mkdir -p "$UNITS"
  cat > "$UNITS/ted-mood.service" <<UNIT
[Unit]
Description=Ted mood drift (one slow step, no model call)

[Service]
Type=oneshot
ExecStart=$ROOT/bin/ted-mood tick
UNIT
  cat > "$UNITS/ted-mood.timer" <<'UNIT'
[Unit]
Description=Hourly Ted mood drift

[Timer]
OnCalendar=hourly
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now ted-mood.timer >/dev/null
  echo "hourly mood timer started"
else
  echo "no systemd user session: to let Ted's mood drift, add this line with crontab -e:"
  echo "  0 * * * * $ROOT/bin/ted-mood tick"
fi
echo "done. Run: ted"
