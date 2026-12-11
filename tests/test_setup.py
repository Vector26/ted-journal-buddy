import io
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import ted_setup as s  # noqa: E402


class Stub(BaseHTTPRequestHandler):
    models = [{"id": "llama3"}, {"id": "nomic-embed-text"}]

    def do_GET(self):
        if self.path == "/v1/models":
            body = json.dumps({"data": self.models}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, *a):
        pass


def serve(models=None):
    handler = type("H", (Stub,), {"models": models or Stub.models})
    srv = HTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


@pytest.fixture
def server():
    srv = serve()
    yield srv
    srv.shutdown()


def closed_port() -> int:
    srv = HTTPServer(("127.0.0.1", 0), Stub)
    port = srv.server_address[1]
    srv.server_close()
    return port


def test_models_listed_without_embedding_models(server):
    assert s.models_at(f"http://127.0.0.1:{server.server_address[1]}/v1") == ["llama3"]
    assert s.models_at(f"http://127.0.0.1:{closed_port()}/v1") is None


def test_detect_finds_running_servers_only(server):
    found = s.detect([(server.server_address[1], "Stub"), (closed_port(), "Nothing")])
    assert [f["name"] for f in found] == ["Stub"]
    assert found[0]["url"].endswith("/v1/chat/completions")


def test_setup_with_one_server_needs_no_questions(server, tmp_path):
    out = io.StringIO()
    cfg = tmp_path / "env"
    assert s.setup(io.StringIO(""), out, [(server.server_address[1], "Stub")], cfg) is True
    c = s.read_config(cfg)
    assert c["TED_LLM_URL"] == f"http://127.0.0.1:{server.server_address[1]}/v1/chat/completions"
    assert c["TED_MODEL"] == "llama3"
    assert "All set" in out.getvalue() and "Saved to" in out.getvalue()


def test_setup_with_two_servers_asks_which(server, tmp_path):
    other = serve([{"id": "qwen"}, {"id": "mistral"}])
    try:
        out = io.StringIO()
        cfg = tmp_path / "env"
        ports = [(server.server_address[1], "First"), (other.server_address[1], "Second")]
        assert s.setup(io.StringIO("2\n2\n"), out, ports, cfg) is True  # second server, then its second model
        c = s.read_config(cfg)
        assert str(other.server_address[1]) in c["TED_LLM_URL"] and c["TED_MODEL"] == "mistral"
        assert "Which one should I use" in out.getvalue()
        assert s.setup(io.StringIO("9\n1\n"), io.StringIO(), ports, cfg) is True  # a wrong number is asked again, not a crash
    finally:
        other.shutdown()


def test_setup_with_no_server_explains_how_to_start_one_and_can_be_skipped(tmp_path):
    out = io.StringIO()
    cfg = tmp_path / "sub" / "env"
    assert s.setup(io.StringIO("s\n"), out, [(closed_port(), "Nothing")], cfg) is False
    text = out.getvalue()
    assert "ollama pull" in text and "llama-server" in text and "LM Studio" in text
    assert "ted setup" in text and cfg.exists(), "a settings file exists so the first-run wizard does not nag again"
    out2 = io.StringIO()
    assert s.setup(io.StringIO(""), out2, [(closed_port(), "Nothing")], tmp_path / "e2") is False, "no one to answer: skip, never loop forever"


def test_setup_waits_for_you_to_start_a_server_then_finds_it(tmp_path):
    probe = HTTPServer(("127.0.0.1", 0), Stub)
    port = probe.server_address[1]
    probe.server_close()  # a free port, nothing listening yet

    class Inp:
        started = None

        def readline(self):
            if not self.started:  # the person starts their model server, then presses Enter
                self.started = HTTPServer(("127.0.0.1", port), Stub)
                threading.Thread(target=self.started.serve_forever, daemon=True).start()
                return "\n"
            return ""

    inp = Inp()
    out = io.StringIO()
    try:
        assert s.setup(inp, out, [(port, "Late")], tmp_path / "env") is True
        assert out.getvalue().count("Looking again") >= 1
    finally:
        if inp.started:
            inp.started.shutdown()


def test_write_config_keeps_other_settings(tmp_path):
    cfg = tmp_path / "env"
    cfg.write_text("TED_LIFE_ROOT=/x\nTED_AUTOSAVE=0\nTED_MODEL=old\n")
    s.write_config(cfg, "http://h/v1/chat/completions", "new")
    c = s.read_config(cfg)
    assert c == {"TED_LLM_URL": "http://h/v1/chat/completions", "TED_MODEL": "new", "TED_LIFE_ROOT": "/x", "TED_AUTOSAVE": "0"}


def test_doctor_says_what_is_wrong_and_how_to_fix_it(server, tmp_path, monkeypatch):
    cfg = tmp_path / "env"
    monkeypatch.setenv("TED_ENV", str(cfg))
    for k in list(os.environ):
        if k.startswith("TED_") and k != "TED_ENV":
            monkeypatch.delenv(k)
    s.write_config(cfg, f"http://127.0.0.1:{server.server_address[1]}/v1/chat/completions", "llama3")
    good = {r["name"]: r for r in s.doctor(tmp_path)}
    assert good["A model is answering"]["ok"] and good["Settings file"]["ok"]
    assert "plain Markdown files" in good["Journal"]["detail"]
    s.write_config(cfg, f"http://127.0.0.1:{closed_port()}/v1/chat/completions", "x")
    bad = {r["name"]: r for r in s.doctor(tmp_path, ports=[(closed_port(), "Nothing")])}
    assert not bad["A model is answering"]["ok"]
    assert "start a model server" in bad["A model is answering"]["fix"]
    seen = {r["name"]: r for r in s.doctor(tmp_path, ports=[(server.server_address[1], "Stub")])}
    assert "ted setup" in seen["A model is answering"]["fix"], "a running server on another port is offered, not ignored"
    monkeypatch.setattr(s.shutil, "which", lambda n: None)
    nopi = {r["name"]: r for r in s.doctor(tmp_path)}
    pi = nopi["pi (the terminal app Ted runs in)"]
    assert not pi["ok"] and "npm" in pi["fix"] and "nodejs.org" in pi["fix"]


def run_ted(*args, env=None):
    e = {**os.environ, "TED_ENV": "/nonexistent", **(env or {})}
    return subprocess.run([str(ROOT / "bin/ted"), *args], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL, env=e)


def test_cli_help_and_doctor():
    h = run_ted("help")
    assert h.returncode == 0 and "ted setup" in h.stdout and "Ctrl+D" in h.stdout
    d = run_ted("doctor", env={"TED_LLM_URL": f"http://127.0.0.1:{closed_port()}/v1/chat/completions"})
    assert "Ted health check" in d.stdout and "how to fix" in d.stdout and d.returncode == 1


def test_no_wizard_when_not_in_a_terminal(tmp_path):
    r = run_ted("-p", "hi there", env={"TED_LLM_URL": f"http://127.0.0.1:{closed_port()}/v1/chat/completions", "TED_STATE": str(tmp_path), "TED_AUTOSAVE": "0"})
    assert "Let's get you set up" not in r.stdout
    assert r.stdout.strip(), "Ted still answers (from his written lines) with the model down"


def test_setup_asks_for_a_crisis_line_and_keeps_it(server, tmp_path):
    cfg = tmp_path / "env"
    line = "In India, Tele-MANAS is free: 14416."
    assert s.setup(io.StringIO(f"{line}\n"), io.StringIO(), [(server.server_address[1], "Stub")], cfg) is True
    assert s.read_config(cfg)["TED_HELPLINE"] == line
    # running setup again and pressing Enter must not wipe it
    assert s.setup(io.StringIO("\n"), io.StringIO(), [(server.server_address[1], "Stub")], cfg) is True
    assert s.read_config(cfg)["TED_HELPLINE"] == line


def test_doctor_notes_a_missing_crisis_line_without_failing(server, tmp_path, monkeypatch):
    monkeypatch.delenv("TED_HELPLINE", raising=False)
    monkeypatch.setenv("TED_ENV", str(tmp_path / "env"))
    cfg = tmp_path / "env"
    s.write_config(cfg, f"http://127.0.0.1:{server.server_address[1]}/v1/chat/completions", "m")
    rows = {r["name"]: r for r in s.doctor(home=tmp_path, ports=[(server.server_address[1], "Stub")])}
    assert rows["Crisis line"]["ok"] is False and rows["Crisis line"]["optional"] is True
    assert "TED_HELPLINE" in rows["Crisis line"]["fix"]
