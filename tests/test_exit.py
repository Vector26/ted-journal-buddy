"""Closing the window must not lose the chat. These drive the real `ted` in a real terminal (pty) and end it the ways
people really end it: Ctrl+D, the terminal closing (SIGHUP), being killed (SIGTERM), a crash (SIGKILL) followed by
the next start. State is a scratch folder and the model is unreachable, so Ted answers from his written lines."""
import os
import pty
import shutil
import signal
import socket
import subprocess
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
pytestmark = pytest.mark.skipif(not shutil.which("pi"), reason="pi is not installed")


def closed_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Ted:
    def __init__(self, state: Path):
        self.state = state
        env = {**os.environ, "TED_STATE": str(state), "TED_LIFE_ROOT": "", "TED_ENV": "/nonexistent", "TED_NO_SETUP": "1", "TED_LLM_URL": f"http://127.0.0.1:{closed_port()}/v1/chat/completions", "TERM": "xterm-256color", "COLUMNS": "100", "LINES": "30"}
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.chdir(ROOT)
            os.execve(str(ROOT / "bin/ted"), [str(ROOT / "bin/ted")], env)
        self.buf = b""

    def read(self, secs: float) -> None:
        end = time.time() + secs
        while time.time() < end:
            try:
                import select

                if select.select([self.fd], [], [], 0.2)[0]:
                    self.buf += os.read(self.fd, 65536)
            except OSError:
                return

    def say(self, line: str) -> None:
        os.write(self.fd, line.encode() + b"\r")

    def wait_for(self, what, secs: float = 40.0) -> bool:
        end = time.time() + secs
        while time.time() < end:
            self.read(0.4)
            if what():
                return True
        return False

    def drafts(self) -> list[Path]:
        return list((self.state / "drafts").glob("*.json")) if (self.state / "drafts").exists() else []

    def journal(self) -> list[Path]:
        return list((self.state / "journal").rglob("*.md")) if (self.state / "journal").exists() else []

    def exited(self, secs: float = 20.0) -> bool:
        end = time.time() + secs
        while time.time() < end:
            self.read(0.2)
            try:
                if os.waitpid(self.pid, os.WNOHANG)[0]:
                    return True
            except ChildProcessError:
                return True
        return False

    def kill(self) -> None:
        try:
            os.kill(self.pid, signal.SIGKILL)
            os.waitpid(self.pid, 0)
        except (ProcessLookupError, ChildProcessError):
            pass


def chatted(t: Ted) -> None:
    assert t.wait_for(lambda: b"Ted" in t.buf, 30), "Ted started"
    t.read(1.0)
    t.say("my boss stole my idea and I feel unseen at work")
    assert t.wait_for(lambda: bool(t.drafts()), 40), "the chat is written to a draft after Ted's reply: " + t.buf.decode(errors="replace")[-400:]


@pytest.mark.parametrize("how", ["ctrl-d", "sighup", "sigterm"])
def test_the_chat_is_saved_however_the_window_ends(tmp_path, how):
    t = Ted(tmp_path)
    try:
        chatted(t)
        if how == "ctrl-d":
            os.write(t.fd, b"\x04")
        else:
            os.kill(t.pid, signal.SIGHUP if how == "sighup" else signal.SIGTERM)
        assert t.exited(), "Ted exits"
        files = t.journal()
        assert len(files) == 1, f"{how}: the chat was saved ({[str(f) for f in files]})"
        text = files[0].read_text()
        assert "**You:** my boss stole my idea" in text and "**Ted:**" in text
    finally:
        t.kill()


def test_a_crash_is_recovered_at_the_next_start(tmp_path):
    t = Ted(tmp_path)
    try:
        chatted(t)
    finally:
        t.kill()  # SIGKILL: nothing can run. Only the draft on disk remains.
    assert not list((tmp_path / "journal").rglob("*.md")) if (tmp_path / "journal").exists() else True, "nothing was saved by the crash itself"
    t2 = Ted(tmp_path)
    try:
        assert t2.wait_for(lambda: bool(t2.journal()), 40), "the next start saves the draft: " + t2.buf.decode(errors="replace")[-300:]
        assert t2.wait_for(lambda: b"before it was" in t2.buf, 10), "Ted tells you he saved the chat from last time"
        assert "**You:** my boss stole my idea" in t2.journal()[0].read_text()
        assert not t2.drafts() or all(d.stem != t2.journal()[0].stem for d in t2.drafts())
    finally:
        t2.kill()
