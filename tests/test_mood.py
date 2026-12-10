import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ted_mood as m


def fresh():
    return {"dials": {k: float(v) for k, v in m.BASELINE.items()}, "targets": dict(m.BASELINE), "pinned": {}}


def test_never_jumps_and_stays_in_range():
    s, rng = fresh(), random.Random(1)
    for _ in range(1000):
        before = dict(s["dials"])
        m.tick(s, rng)
        for k in m.DIALS:
            assert abs(s["dials"][k] - before[k]) <= m.STEP + 1e-9
            assert 0 <= s["dials"][k] <= 100


def test_actually_drifts():
    s, rng = fresh(), random.Random(2)
    seen = set()
    for _ in range(200):
        m.tick(s, rng)
        seen.add(round(s["dials"]["candor"]))
    assert len(seen) > 5


def test_pinned_dial_holds_and_effective_reports_pin():
    s, rng = fresh(), random.Random(3)
    s["pinned"]["candor"] = 90.0
    start = s["dials"]["candor"]
    for _ in range(50):
        m.tick(s, rng)
    assert s["dials"]["candor"] == start
    assert m.effective(s)["candor"] == 90


def test_corrupt_file_falls_back_to_baseline(tmp_path):
    p = tmp_path / "mood.json"
    p.write_text("{nope")
    assert m.effective(m.load(p)) == m.BASELINE


def test_save_load_roundtrip(tmp_path):
    p = tmp_path / "sub" / "mood.json"
    s = fresh()
    m.tick(s, random.Random(4))
    m.save(s, p)
    assert m.load(p)["dials"] == s["dials"]
