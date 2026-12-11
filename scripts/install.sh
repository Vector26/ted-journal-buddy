#!/usr/bin/env bash
# One-step setup: puts `ted`, `ted-log` and `ted-mood` on your PATH and starts the hourly mood timer.
# (The settings file is made by `ted` itself the first time you run it.)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${BIN_DIR:-$HOME/.local/bin}"

echo "Setting up Ted..."
command -v python3 >/dev/null || { echo "Ted needs Python 3 (https://www.python.org). Install it and run this again."; exit 1; }
command -v node >/dev/null || { echo "Ted needs Node.js (https://nodejs.org). Install it and run this again."; exit 1; }
if ! command -v pi >/dev/null; then
  echo "Ted lives inside a small terminal app called pi, which isn't installed yet."
  if [ -t 0 ] && command -v npm >/dev/null; then
    read -r -p "Install it now with npm? [Y/n] " yn
    case "${yn:-Y}" in
      [Nn]*) echo "OK. Install it later with: npm install -g @mariozechner/pi-coding-agent" ;;
      *) npm install -g @mariozechner/pi-coding-agent ;;
    esac
  else
    echo "Install it with: npm install -g @mariozechner/pi-coding-agent"
  fi
fi

mkdir -p "$BIN"
for c in ted ted-log ted-mood; do ln -sf "$ROOT/bin/$c" "$BIN/$c"; done
echo "commands linked into $BIN"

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
case ":$PATH:" in *":$BIN:"*) ;; *) echo "Note: add $BIN to your PATH (for example: echo 'export PATH=\"$BIN:\$PATH\"' >> ~/.bashrc), then open a new terminal." ;; esac
echo
echo "All done. Next: type  ted  and say hi. The first time, I'll find your model and set myself up."
echo "Anything odd later? Run  ted doctor."
