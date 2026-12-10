"""Ted's mood matrix: seven dials (0-100) that drift slowly. Stdlib only, no model call.

  python3 ted_mood.py tick            one hourly step (the only background job)
  python3 ted_mood.py show            print the dials as JSON
  python3 ted_mood.py pin k=v ...     hold dials at a value (ticks skip them)
  python3 ted_mood.py unpin [k ...]   release some or all pins
  python3 ted_mood.py random          fresh targets now (the drift is still gradual)

Each dial walks toward a target by at most STEP points per tick; the target is redrawn with
probability P_REDRAW and otherwise pulled toward Ted's baseline, so no dial can jump and none
can wander off for long. State lives in $TED_STATE (default ~/.local/state/ted/mood.json).
"""
from __future__ import annotations

import json
import os
import random
import sys
import tempfile
from pathlib import Path

BASELINE = {"joy": 75, "belief": 85, "candor": 55, "silliness": 50, "anecdote": 60, "empathy": 80, "challenge": 45}
STEP = 6.0
P_REDRAW = 0.25
SPREAD = 25  # a redrawn target lies within +-SPREAD of the baseline
DIALS = tuple(BASELINE)


def state_path() -> Path:
    return Path(os.environ.get("TED_STATE") or Path.home() / ".local/state/ted") / "mood.json"


def _clamp(v: float) -> float:
    return max(0.0, min(100.0, v))


def load(path: Path | None = None) -> dict:
    path = path or state_path()
    try:
        d = json.loads(path.read_text())
        if all(isinstance(d["dials"][k], (int, float)) for k in DIALS):
            return {"dials": {k: _clamp(float(d["dials"][k])) for k in DIALS},
                    "targets": {k: _clamp(float(d.get("targets", {}).get(k, BASELINE[k]))) for k in DIALS},
                    "pinned": {k: _clamp(float(v)) for k, v in d.get("pinned", {}).items() if k in DIALS}}
    except (OSError, ValueError, KeyError, TypeError):
        pass  # missing or corrupt: start from Ted's baseline
    return {"dials": dict(map(lambda k: (k, float(BASELINE[k])), DIALS)), "targets": dict(BASELINE), "pinned": {}}


def save(state: dict, path: Path | None = None) -> None:
    path = path or state_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".mood-")
    with os.fdopen(fd, "w") as f:
        json.dump(state, f, indent=1)
    os.replace(tmp, path)  # atomic: a reader never sees half a file


def effective(state: dict) -> dict[str, int]:
    """What the extension reads: pins override the drifting value."""
    return {k: round(state["pinned"].get(k, state["dials"][k])) for k in DIALS}


def tick(state: dict, rng: random.Random) -> dict:
    for k in DIALS:
        if rng.random() < P_REDRAW:
            state["targets"][k] = _clamp(BASELINE[k] + rng.uniform(-SPREAD, SPREAD))
        else:  # drift the target back toward home
            state["targets"][k] += (BASELINE[k] - state["targets"][k]) * 0.1
        if k in state["pinned"]:
            continue
        gap = state["targets"][k] - state["dials"][k]
        state["dials"][k] = _clamp(state["dials"][k] + max(-STEP, min(STEP, gap)))
    return state


def main(argv: list[str]) -> int:
    cmd, rest = (argv[1] if len(argv) > 1 else "show"), argv[2:]
    state = load()
    if cmd == "tick":
        save(tick(state, random.Random()))
    elif cmd == "random":
        for k in DIALS:
            state["targets"][k] = _clamp(BASELINE[k] + random.uniform(-SPREAD, SPREAD))
        save(state)
    elif cmd == "pin":
        for a in rest:
            k, _, v = a.partition("=")
            if k not in DIALS or not v.lstrip("-").isdigit():
                print(f"usage: pin <{'|'.join(DIALS)}>=0-100", file=sys.stderr)
                return 2
            state["pinned"][k] = _clamp(float(v))
        save(state)
    elif cmd == "unpin":
        for k in rest or list(state["pinned"]):
            state["pinned"].pop(k, None)
        save(state)
    elif cmd != "show":
        print(__doc__, file=sys.stderr)
        return 2
    print(json.dumps({"dials": effective(state), "pinned": state["pinned"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
