import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { COOLDOWN, type Grudges, personKey, resolvePerson, ventAbout } from "../extensions/lib/guard.ts";
import { flush, formatConversation, recall, save, takeawaysOf } from "../extensions/lib/journal.ts";

const DAY = 24 * 3600 * 1000;

test("guard: grumbles are fine, repeated anger breaks once, then cools", () => {
	const g: Grudges = {};
	let t = 0;
	const hits = [2, 2, 2, 2].map(() => ventAbout(g, "boss", 2, (t += 60_000)));
	assert.deepEqual(hits, [false, false, true, false]); // 2.5, 5, 7.5 -> break, then cooled to 2 -> 4.5
	assert.ok(g.boss.score < 6);
});

test("guard: contempt breaks immediately; the score decays over days", () => {
	const g: Grudges = {};
	assert.equal(ventAbout(g, "ex", 3, 0), true);
	assert.equal(g.ex.score, COOLDOWN);
	ventAbout(g, "boss", 2, 0);
	ventAbout(g, "boss", 2, 0);
	assert.equal(ventAbout(g, "boss", 2, 30 * DAY), false); // a month later the first two have faded
});

test("guard: names are normalised", () => {
	assert.equal(personKey("My Boss."), "boss");
	assert.equal(personKey(undefined), "");
});

test("journal: failure goes to the outbox, flush resends in order and stops while still down", () => {
	const dir = mkdtempSync(join(tmpdir(), "ted-"));
	const e = (n: string) => ({ title: n, summary: "The client talked.", takeaways: ["t"], conversation: [{ who: "you" as const, text: "p" }, { who: "ted" as const, text: "r" }] });
	const down = () => ({ ok: false });
	assert.equal(save(e("one"), undefined, down, dir).where, "outbox");
	assert.equal(save(e("two"), undefined, down, dir).where, "outbox");
	assert.equal(flush(down, dir), 0);
	assert.equal(readdirSync(join(dir, "outbox")).length, 2);
	const sent: string[] = [];
	assert.equal(flush((_t, _o, a: any) => (sent.push(a.title), { ok: true }), dir), 2);
	assert.deepEqual(sent, ["one", "two"]);
	assert.deepEqual(save(e("three"), undefined, () => ({ ok: true, data: { ref: "ab12" } }), dir), { where: "appflowy", ref: "ab12" });
	const ops: string[] = [];
	assert.deepEqual(save(e("three"), "ab12", (_t, op) => (ops.push(op), { ok: true }), dir), { where: "appflowy", ref: "ab12" });
	assert.deepEqual(ops, ["update"], "a second save updates the same row instead of making a duplicate");
});

test("journal: recall reads takeaways; AppFlowy down gives nothing, not an error", () => {
	assert.deepEqual(takeawaysOf("## Initial Prompt\n\nx\n\n## Takeaways\n\n- try talking to her\n- sleep\n\n---\n\nfooter"), ["try talking to her", "sleep"]);
	const fake = (_t: string, op: string) => (op === "list" ? { ok: true, data: { rows: [{ ref: "ab", title: "Ted · d · boss" }] } } : { ok: true, data: { body: "## Takeaways\n\n- be fair\n" } });
	assert.deepEqual(recall(3, fake), [{ title: "Ted · d · boss", themes: [], takeaways: ["be fair"] }]);
	assert.deepEqual(recall(3, () => ({ ok: false })), []);
});

test("guard: placeholders and pronouns are not people; an unnamed 'he' keeps the last person's grudge", () => {
	for (const junk of ["colleague person mentioned", "Unknown", "he", "N/A", "", "someone"]) assert.equal(personKey(junk), "");
	assert.equal(resolvePerson("he", "boss"), "boss");
	assert.equal(resolvePerson("", ""), "someone");
	assert.equal(resolvePerson("My Boss", "ex"), "boss");
});

test("journal: the conversation is a to-and-fro script, You and Ted, in order", () => {
	assert.equal(formatConversation([{ who: "you", text: "hi " }, { who: "ted", text: "Hey! Good to see you." }, { who: "you", text: "rough day" }]), "**You:** hi\n\n**Ted:** Hey! Good to see you.\n\n**You:** rough day");
	assert.equal(formatConversation([]), "");
});

test("journal: recall returns the newest sessions first, whatever order AppFlowy lists them", () => {
	const rows = [{ ref: "old", title: "old", Created: "2026-01-01T00:00:00+00:00" }, { ref: "new", title: "new", Created: "2026-12-01T00:00:00+00:00" }, { ref: "mid", title: "mid", Created: "2026-06-01T00:00:00+00:00" }];
	const fake = (_t: string, op: string, a: any) => (op === "list" ? { ok: true, data: { rows } } : { ok: true, data: { body: `## Takeaways\n\n- ${a.ref}\n` } });
	assert.deepEqual(recall(2, fake).map((r) => r.title), ["new", "mid"]);
});

import { background, linksIn } from "../extensions/lib/read.ts";

test("read: links are found in prose, background is capped and labelled", () => {
	const l = "https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa";
	assert.deepEqual(linksIn(`look at this ${l} please, and ${l}`), [l]);
	assert.deepEqual(linksIn("no link here, just /app/ words"), []);
	const bg = background([{ title: "Journal", kind: "journal", text: "x".repeat(9000) }, { title: "B", text: "second" }], 100);
	assert.ok(bg.startsWith("[journal: Journal]"));
	assert.ok(bg.length < 200);
});
