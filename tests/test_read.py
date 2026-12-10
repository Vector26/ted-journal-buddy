import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import ted_read as r


def test_document_is_read_in_order_with_structure():
    doc = {
        "blocks": {
            "p": {"ty": "page", "children": "p", "external_id": None, "data": "{}"},
            "h": {"ty": "heading", "children": "h", "external_id": "t1", "data": '{"level":2}'},
            "a": {"ty": "paragraph", "children": "a", "external_id": "t2", "data": "{}"},
            "b": {"ty": "bulleted_list", "children": "b", "external_id": "t3", "data": "{}"},
        },
        "meta": {"children_map": {"p": ["h", "a", "b"], "h": [], "a": [], "b": []}, "text_map": {"t1": "Monday", "t2": "I was tired", "t3": "call mom"}},
    }
    assert r.doc_text(doc) == "## Monday\nI was tired\n- call mom"


def test_link_pattern_takes_workspace_and_view_ids_only():
    m = r.LINK.search("https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa?x=1")
    assert m and m.group(2).startswith("66666666")
    assert r.LINK.search("https://h/app/../../etc/passwd") is None


def test_long_text_is_clipped():
    assert len(r.clip("x" * 20000)) < r.MAX_CHARS + 20
