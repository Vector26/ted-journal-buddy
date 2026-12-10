"""Read-only access to the AppFlowy journal for Ted.

  python3 ted_read.py <AppFlowy link | words from an entry title>   ->  one JSON object on stdout
  {"ok": true, "kind": "journal|database|document|entry", "title": "...", "text": "..."}  or  {"ok": false, "error": "..."}

Only GET requests and the read ops of apollo_life are used; nothing here can create, change or delete a page.
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(os.environ.get("TED_LIFE_ROOT") or ".")
MAX_CHARS = 6000
UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
LINK = re.compile(rf"/app/({UUID})/({UUID})")


def out(obj: dict) -> None:
    print(json.dumps(obj, ensure_ascii=False))


def doc_text(doc: dict) -> str:
    """Walk an AppFlowy document in reading order and return plain text with light structure."""
    blocks, meta = doc["blocks"], doc["meta"]
    kids, texts = meta["children_map"], meta["text_map"]
    root = next((b for b in blocks.values() if b.get("ty") == "page"), None)
    lines: list[str] = []

    def walk(b: dict, depth: int) -> None:
        if depth > 12:
            return
        t = texts.get(b.get("external_id") or "", "")
        ty = b.get("ty", "")
        if t.strip():
            try:
                level = int(json.loads(b.get("data") or "{}").get("level", 1))
            except ValueError:
                level = 1
            prefix = {"heading": "#" * level + " ", "bulleted_list": "- ", "numbered_list": "1. ", "todo_list": "- [ ] ", "quote": "> "}.get(ty, "")
            lines.append("  " * max(0, depth - 1) + prefix + t.strip())
        for cid in kids.get(b.get("children", ""), []):
            if cid in blocks:
                walk(blocks[cid], depth + 1)

    if root:
        walk(root, 0)
    return "\n".join(lines)


def clip(s: str) -> str:
    return s if len(s) <= MAX_CHARS else s[:MAX_CHARS] + "\n[...cut]"


def entry_text(row: dict) -> str:
    head = f"{row.get('Created', '')[:10]}  {row.get('title', '')}  [{row.get('Tags', '')}]".strip()
    return f"{head}\n{(row.get('body') or '').strip()[:900]}"


def main(arg: str) -> dict:
    sys.path.insert(0, str(ROOT))
    os.chdir(ROOT)
    from af_api import api  # noqa: PLC0415
    from apollo_life import core  # noqa: PLC0415

    ws = core._ws()
    journal_db = core._target("journal")["af_database_id"]
    m = LINK.search(arg)
    if m:
        wsid, vid = m.group(1), m.group(2)
        if wsid.lower() != ws.lower():
            return {"ok": False, "error": "That link is from a different AppFlowy workspace."}
        try:
            view = api("GET", f"/api/workspace/{ws}/page-view/{vid}")["data"]["view"]
        except Exception:  # noqa: BLE001
            view = None
        if view is None:  # maybe a row of the journal
            try:
                r = core.run("journal", "get", {"id": vid})
                return {"ok": True, "kind": "entry", "title": r["title"], "text": clip(entry_text(r))}
            except Exception:  # noqa: BLE001
                return {"ok": False, "error": "I could not open that page."}
        db = (view.get("extra") or {}).get("database_id")
        title = view.get("name") or "Untitled"
        if db:
            ids = core._all_ids(db)
            rows = core._row_view(db, core._details(db, ids, with_doc=False))
            rows.sort(key=lambda r: str(r.get("Created", "")), reverse=True)
            recent = [r for r in rows if not r.get("by_apollo")][:8]  # their own writing, not Ted's or Apollo's notes
            docs = {d["id"]: d for d in core._details(db, [r["id"] for r in recent], with_doc=True)}
            for r in recent:
                r["body"] = (docs.get(r["id"]) or {}).get("doc") or ""
            kind = "journal" if db == journal_db else "database"
            text = f"{len(rows)} entries in this database. Most recent:\n\n" + "\n\n".join(entry_text(r) for r in recent)
            return {"ok": True, "kind": kind, "title": title, "text": clip(text)}
        doc = api("GET", f"/api/workspace/v1/{ws}/collab/{vid}/json?collab_type=0")["data"]["collab"]["document"]
        return {"ok": True, "kind": "document", "title": title, "text": clip(doc_text(doc))}
    # Not a link: look an entry up by words from its title.
    q = arg.strip()
    if not q:
        return {"ok": False, "error": "Give me a link or some words from an entry's title."}
    hits = core.run("journal", "list", {"query": q, "limit": 3})["rows"]
    if not hits:
        return {"ok": False, "error": f"No journal entry matches '{q[:60]}'."}
    r = core.run("journal", "get", {"id": hits[0]["id"]})
    return {"ok": True, "kind": "entry", "title": r["title"], "text": clip(entry_text(r))}


if __name__ == "__main__":
    try:
        out(main(" ".join(sys.argv[1:])))
    except Exception as e:  # noqa: BLE001
        out({"ok": False, "error": f"could not read: {str(e)[:160]}"})
