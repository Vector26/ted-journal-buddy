"""First-run setup and health check for Ted. Standard library only.

  python3 ted_setup.py setup     friendly walk-through: finds your local model, writes ~/.config/ted/env
  python3 ted_setup.py doctor    checks everything Ted needs and says how to fix what is missing
  python3 ted_setup.py detect    prints the model servers it can see (JSON)

`bin/ted` calls `setup` by itself the first time you run it in a terminal, and `ted doctor` any time.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

# Servers that speak the OpenAI chat format, with the port each one uses by default.
KNOWN = [
    (8080, "llama.cpp (llama-server)"),
    (11434, "Ollama"),
    (1234, "LM Studio"),
    (8000, "vLLM"),
    (5001, "KoboldCpp"),
]

START_HELP = """\
  I could not find a model server on this computer yet. Pick whichever you like, start it, then come back:

    Ollama (easiest)    https://ollama.com        ->   ollama pull llama3.2
    LM Studio           https://lmstudio.ai       ->   download a model, then "Start Server"
    llama.cpp           https://github.com/ggml-org/llama.cpp
                                                  ->   llama-server -m your-model.gguf --port 8080

  Any chat model of about 7B or bigger works. Everything stays on your computer.
"""


def _get(url: str, timeout: float = 0.9):
    with urllib.request.urlopen(url, timeout=timeout) as r:  # noqa: S310 (localhost only)
        return json.load(r)


def models_at(base: str) -> list[str] | None:
    """Model names a server at `base` (like http://127.0.0.1:8080/v1) offers, or None if nothing answers."""
    try:
        d = _get(f"{base}/models")
    except Exception:  # noqa: BLE001
        return None
    items = d.get("data") or d.get("models") or []
    names = [str(m.get("id") or m.get("name") or m.get("model")) for m in items if isinstance(m, dict)]
    return [n for n in names if not any(w in n.lower() for w in ("embed", "rerank"))]  # chat models only


def detect(ports=None) -> list[dict]:
    """Every model server answering on localhost: {name, base, url, models}."""
    found = []
    for port, name in ports or KNOWN:
        base = f"http://127.0.0.1:{port}/v1"
        m = models_at(base)
        if m is not None:
            found.append({"name": name, "base": base, "url": f"{base}/chat/completions", "models": m})
    return found


def config_path(home: Path | None = None) -> Path:
    return Path(os.environ.get("TED_ENV") or (home or Path.home()) / ".config/ted/env")


def read_config(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    try:
        for line in path.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip()
    except OSError:
        pass
    return out


TEMPLATE = """\
# Ted's settings. `ted setup` rewrites the first two; the rest are optional (remove the # to use one).
TED_LLM_URL={url}
TED_MODEL={model}
# What Ted says in a crisis, one sentence with your country's line (he never invents a number):
#TED_HELPLINE=In India, Tele-MANAS is free and open all day and night: 14416.
# Where to turn if someone is hurting you (shown when you tell Ted about abuse):
#TED_ABUSE_LINE=In India, the women's helpline is 181, and 112 is the emergency number.
# Do not save the chat automatically when you leave:
#TED_AUTOSAVE=0
# Save chats to an AppFlowy Journal instead of plain Markdown files (folder holding the apollo_life tools):
#TED_LIFE_ROOT=/path/to/appflowy-helper
"""


def write_config(path: Path, url: str, model: str, helpline: str = "") -> None:
    """Write the settings, keeping any other keys the person already set."""
    old = read_config(path)
    extra = {k: v for k, v in old.items() if k not in ("TED_LLM_URL", "TED_MODEL") and not (helpline and k == "TED_HELPLINE")}
    if helpline:
        extra["TED_HELPLINE"] = helpline
    path.parent.mkdir(parents=True, exist_ok=True)
    text = TEMPLATE.format(url=url, model=model or "ted")
    for k, v in extra.items():
        text += f"{k}={v}\n"
    path.write_text(text)


def _ask(prompt: str, default: str, inp, out) -> str | None:
    """The answer typed (or the default on a bare Enter); None when there is no one there to answer (end of input)."""
    out.write(f"{prompt} ")
    out.flush()
    line = inp.readline()
    return (line.strip() or default) if line else None


def _choose(options: list[str], label: str, inp, out) -> int:
    if len(options) == 1:
        out.write(f"    {options[0]}\n")
        return 0
    for i, o in enumerate(options, 1):
        out.write(f"    {i}) {o}\n")
    while True:
        a = _ask(f"  Which {label}? [1]", "1", inp, out) or "1"
        if a.isdigit() and 1 <= int(a) <= len(options):
            return int(a) - 1
        out.write("  Please type one of the numbers.\n")


def setup(inp=sys.stdin, out=sys.stdout, ports=None, path: Path | None = None) -> bool:
    """The first-run walk-through. Returns True when Ted is ready to talk (a model was chosen), False if skipped."""
    path = path or config_path()
    out.write("\n  Hi, I'm Ted. Let's get you set up. This takes about a minute and only happens once.\n\n")
    out.write("  Step 1 of 2: a brain for me. I run on a language model that lives on your own computer.\n")
    out.write("  Looking for one...\n\n")
    while True:
        servers = detect(ports)
        if servers:
            break
        out.write(START_HELP + "\n")
        a = _ask("  Press Enter when it's running to look again, or type s to skip for now:", "", inp, out)
        if a is None or a.lower().startswith("s"):
            out.write("\n  No problem. I'll use my written backup lines until a model is running. Run `ted setup` any time to finish.\n\n")
            write_config(path, "http://127.0.0.1:8080/v1/chat/completions", "ted")
            return False
        out.write("\n  Looking again...\n\n")
    choices = [f"{s['name']}  ({s['base']})  models: {', '.join(s['models'][:3]) or 'unnamed'}" for s in servers]
    out.write(f"  Found {len(servers)} model server{'s' if len(servers) != 1 else ''}:\n")
    s = servers[_choose(choices, "one should I use", inp, out)]
    model = ""
    if len(s["models"]) > 1:
        out.write(f"\n  {s['name']} has several models:\n")
        model = s["models"][_choose(s["models"], "model", inp, out)]
    elif s["models"]:
        model = s["models"][0]
    out.write(f"\n  Using {s['name']}{f' with {model}' if model else ''}.\n")
    out.write("\n  Step 2 of 2: for the rare hard moment. If you are ever in crisis, which line should I point you to?\n")
    out.write("  Type it as one sentence, for example:  In India, Tele-MANAS is free and open all day and night: 14416.\n")
    out.write("  (Press Enter to skip. I never make up a number: without one I will only say 'call your local emergency number'.)\n")
    helpline = _ask("  Your line:", "", inp, out) or ""
    write_config(path, s["url"], model, helpline)
    out.write(f"\n  Saved to {path}.\n")
    out.write("\n  All set. Just talk to me; I'll show you around once we start.\n\n")
    return True


def check(name: str, ok: bool, detail: str, fix: str = "", optional: bool = False) -> dict:
    return {"name": name, "ok": ok, "detail": detail, "fix": fix, "optional": optional}


def doctor(home: Path | None = None, ports=None) -> list[dict]:
    home = home or Path.home()
    root = Path(__file__).resolve().parent
    cfg_path = config_path(home)
    cfg = {**read_config(cfg_path), **{k: v for k, v in os.environ.items() if k.startswith("TED_")}}
    results = []

    pi = shutil.which("pi")
    ver = ""
    if pi:
        try:
            r = subprocess.run([pi, "--version"], capture_output=True, text=True, timeout=10)
            ver = (r.stdout + r.stderr).strip().splitlines()[0] if (r.stdout + r.stderr).strip() else ""
        except Exception:  # noqa: BLE001
            pass
    results.append(check("pi (the terminal app Ted runs in)", bool(pi), f"installed {ver}".strip() if pi else "not found", "install it: npm install -g @mariozechner/pi-coding-agent  (needs Node.js, nodejs.org)"))

    url = cfg.get("TED_LLM_URL", "http://127.0.0.1:8080/v1/chat/completions")
    base = url.removesuffix("/chat/completions")
    m = models_at(base)
    if m is not None:
        results.append(check("A model is answering", True, f"{base}  ({', '.join(m[:3]) or 'unnamed'})"))
    else:
        seen = detect(ports)
        fix = f"another server is running at {seen[0]['base']}: run `ted setup` to use it" if seen else "start a model server (Ollama, LM Studio or llama.cpp), then run `ted setup`. Until then Ted uses his written backup lines"
        results.append(check("A model is answering", False, f"nothing at {base}", fix))

    results.append(check("Settings file", cfg_path.exists(), str(cfg_path) if cfg_path.exists() else "not created yet", "run `ted setup`"))
    results.append(check(
        "Crisis line",
        bool(cfg.get("TED_HELPLINE")),
        cfg.get("TED_HELPLINE") or "not set: in a crisis Ted can only say 'call your local emergency number'",
        f"add one sentence with your country's line to {cfg_path}, e.g.  TED_HELPLINE=In India, Tele-MANAS is free and open all day and night: 14416.  (or run `ted setup`)",
        optional=True,
    ))

    state = Path(cfg.get("TED_STATE") or home / ".local/state/ted")
    if cfg.get("TED_LIFE_ROOT"):
        ok = Path(cfg["TED_LIFE_ROOT"]).is_dir()
        results.append(check("Journal", ok, f"AppFlowy helper at {cfg['TED_LIFE_ROOT']}", "the TED_LIFE_ROOT folder is missing: fix the path in your settings file, or remove it to use plain files"))
    else:
        n = len(list((state / "journal").rglob("*.md"))) if (state / "journal").exists() else 0
        results.append(check("Journal", True, f"plain Markdown files in {state / 'journal'} ({n} saved chat{'s' if n != 1 else ''})"))

    timer = False
    if shutil.which("systemctl"):
        try:
            timer = subprocess.run(["systemctl", "--user", "is-enabled", "ted-mood.timer"], capture_output=True, text=True, timeout=5).returncode == 0
        except Exception:  # noqa: BLE001
            pass
    results.append(check("Mood drift timer", timer, "running hourly" if timer else "not set up (Ted's mood just stays at his usual)", f"run {root / 'scripts/install.sh'} to turn it on", optional=True))
    return results


def print_doctor(results: list[dict], out=sys.stdout) -> bool:
    out.write("\n  Ted health check\n\n")
    bad = 0
    for r in results:
        mark = "✓" if r["ok"] else ("-" if r["optional"] else "✗")
        out.write(f"   {mark} {r['name']}: {r['detail']}\n")
        if not r["ok"] and r["fix"]:
            out.write(f"       how to fix: {r['fix']}\n")
        bad += (not r["ok"]) and not r["optional"]
    out.write("\n  " + ("All good. Run `ted` and say hi." if not bad else f"{bad} thing{'s' if bad != 1 else ''} to fix, see above.") + "\n\n")
    return bad == 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "doctor"
    if cmd == "setup":
        sys.exit(0 if setup() else 3)
    if cmd == "doctor":
        sys.exit(0 if print_doctor(doctor()) else 1)
    if cmd == "detect":
        print(json.dumps(detect()))
        sys.exit(0)
    print(__doc__)
    sys.exit(2)
