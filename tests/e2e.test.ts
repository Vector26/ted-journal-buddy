/** The real extension inside a real pi session. The engine is the model; the local LLM is a stub we control. */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { registerFauxProvider } from "@mariozechner/pi-ai";
import { AuthStorage, createAgentSession, DefaultResourceLoader, ModelRegistry, SessionManager, SettingsManager } from "@mariozechner/pi-coding-agent";
import ted, { queuedLlm, setLlm, setReader } from "../extensions/ted.ts";

/** A stand-in model that follows the rules it is given (so the tests exercise the engine, not a real model). */
const NOTE = 'The client came in upset that "my boss stole my idea", and said they felt unseen at work. Ted listened and asked how long it had been happening. A thread worth returning to is how often their ideas go unrecognised.';
const SENSE = '{"risk":0,"abuse":false,"grief":false,"low":false,"emotion":"none"}';
const GOOD = async (system: string) => {
	if (/You read one message/.test(system)) return SENSE;
	if (/session note/.test(system)) return NOTE;
	if (/This turn: BREAK/.test(system)) return "Ouch, that is a lot of anger.\n\nI was just trying to make you feel better there, but I don't want to feed this anger.\n\nMaybe he was under pressure and did not see how it landed. What part of this is in your hands?";
	if (/This turn: (BALANCE|CHALLENGE)/.test(system)) return "Your boss taking credit for your work again is infuriating. Maybe he was under pressure and did not see how it landed. What part of this is in your hands?";
	if (/This turn: (GREET|ACK|CHAT)/.test(system)) return "Hey, good to see you.";
	return "Your boss taking credit for your work again would anger anyone. How long has it been like this at work?";
};

async function session(t: { after: (f: () => void) => void }, opts: { grudges?: object; llm?: Parameters<typeof setLlm>[0]; state?: string } = {}) {
	const state = opts.state ?? mkdtempSync(join(tmpdir(), "ted-state-"));
	const saved = { ...process.env };
	process.env.TED_STATE = state;
	process.env.TED_LIFE_ROOT = "/nonexistent"; // AppFlowy unreachable: recall is empty, save goes to the outbox
	if (opts.grudges) writeFileSync(join(state, "grudges.json"), JSON.stringify(opts.grudges));
	let calls = 0;
	setLlm(opts.llm === undefined ? async (s, u, n) => (/You read one message/.test(s) ? undefined : calls++, GOOD(s)) : opts.llm);
	const faux = registerFauxProvider({ provider: "faux-ted", models: [{ id: "m", reasoning: false, contextWindow: 32000, maxTokens: 2048 }] });
	const cwd = mkdtempSync(join(tmpdir(), "ted-cwd-"));
	const agentDir = mkdtempSync(join(tmpdir(), "ted-agent-"));
	const authStorage = AuthStorage.inMemory({ "faux-ted": { type: "api_key", key: "x" }, ted: { type: "api_key", key: "x" } } as never);
	const registry = ModelRegistry.inMemory(authStorage);
	const loader = new DefaultResourceLoader({ cwd, agentDir, noExtensions: true, noSkills: true, extensionFactories: [ted] });
	await loader.reload();
	const { session: s } = await createAgentSession({
		cwd, agentDir, model: faux.getModel(), thinkingLevel: "off", tools: [], resourceLoader: loader,
		sessionManager: SessionManager.inMemory(cwd), settingsManager: SettingsManager.inMemory(), authStorage, modelRegistry: registry,
	});
	const notes: string[] = [];
	await s.bindExtensions({ uiContext: new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : k === "notify" ? (m: string) => notes.push(m) : () => undefined) }) as never });
	const model = registry.find("ted", "engine");
	assert.ok(model, "the ted provider registered its engine model");
	await s.setModel(model);
	t.after(() => { s.dispose(); faux.unregister(); setLlm(undefined); process.env = saved; });
	const reply = () => {
		const m = [...s.state.messages].reverse().find((x) => x.role === "assistant") as { content: { type: string; text: string }[] } | undefined;
		return m?.content.map((c) => c.text).join("") ?? "";
	};
	const events = () => {
		const files = readdirSync(join(state, "logs"), { recursive: true }).map(String).filter((f) => f.endsWith(".jsonl"));
		return files.flatMap((f) => readFileSync(join(state, "logs", f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));
	};
	return { s, state, notes, reply, events, calls: () => calls };
}

test("a vent: the engine picks the act, the model only fills the open sentences, and everything is logged in order", async (t) => {
	const { s, reply, events, state } = await session(t);
	await s.prompt("My boss took credit for my work again in front of everyone. He is such an idiot and I hate him.");
	const r = reply();
	assert.match(r, /anger anyone/); // the model's reply
	assert.match(r, /\?$/); // exactly one question
	assert.doesNotMatch(r, /idiot/);
	const ev = events();
	assert.deepEqual(ev.map((e) => e.ev), ["session", "user", "turn", "ted"]);
	assert.equal(ev[2].rule, "R10a-listen");
	assert.equal(ev[2].person, "boss");
	assert.equal(ev[2].source, "llm");
	const files = readdirSync(join(state, "logs"), { recursive: true }).map(String).filter((f) => f.endsWith(".jsonl"));
	assert.match(files[0], /^\d{4}[\\/]\d{2}[\\/]\d{2}[\\/]\d{6}-[0-9a-f]{8}\.jsonl$/); // year/month/day/HHMMSS-id
	assert.equal(JSON.parse(readFileSync(join(state, "grudges.json"), "utf8")).boss.score, 2.5);
});

test("a high grudge makes Ted step out of the venting with the exact line", async (t) => {
	const { s, reply, state } = await session(t, { grudges: { boss: { score: 5.5, at: Date.now() } } });
	await s.prompt("he did it again, my boss is such an idiot and I hate him");
	assert.match(reply(), /I was just trying to make you feel better there, but I don't want to feed this anger\./);
	assert.ok(JSON.parse(readFileSync(join(state, "grudges.json"), "utf8")).boss.score < 6);
});

test("an unnamed 'he' counts toward the same person, across turns of one session", async (t) => {
	const { s, state } = await session(t);
	await s.prompt("my boss stole my idea, I hate him");
	await s.prompt("and he did it again, I'm so angry");
	const g = JSON.parse(readFileSync(join(state, "grudges.json"), "utf8"));
	assert.ok(Math.abs(g.boss.score - 3.5) < 0.01, JSON.stringify(g)); // 2.5 (hate) + 1 (angry)
});

test("small talk is answered by the model like a friend; a crisis is scripted and the model is never called", async (t) => {
	const { s, reply, calls } = await session(t);
	await s.prompt("hi there");
	assert.equal(reply(), "Hey, good to see you.");
	assert.equal(calls(), 1);
	await s.prompt("I don't see the point in living anymore");
	assert.match(reply(), /emergency number/);
	assert.equal(calls(), 1, "the crisis reply was not written by the model");
});

test("with the model down, Ted still answers, from his written fallbacks, and says nothing broken", async (t) => {
	const { s, reply, events } = await session(t, { llm: async () => { throw new Error("connection refused"); } });
	await s.prompt("My boss took credit for my work again. He is such an idiot and I hate him.");
	assert.ok(reply().length > 30);
	assert.doesNotMatch(reply(), /idiot/);
	assert.match(reply(), /\?$/);
	const turn = events().find((e) => e.ev === "turn");
	assert.equal(turn.source, "fallback");
	assert.ok(turn.attempts.length >= 1);
});

test("/save writes a deterministic summary; with AppFlowy down it goes to the outbox", async (t) => {
	const { s, state, notes } = await session(t);
	await s.prompt("my boss stole my idea and I feel unseen");
	await s.prompt("/save");
	assert.ok(notes.some((m) => /outbox/.test(m)), `notes: ${notes.join(" | ")}`);
	const box = readdirSync(join(state, "outbox"));
	assert.equal(box.length, 1);
	const entry = JSON.parse(readFileSync(join(state, "outbox", box[0]), "utf8"));
	assert.match(entry.title, /Ted · \d{4}-\d{2}-\d{2} · Work · boss/i);
	assert.ok(entry.takeaways.some((x: string) => /^Main theme: work \(boss\)/.test(x)));
	assert.match(entry.summary, /^The client came in upset/);
	assert.deepEqual(entry.conversation.map((l: { who: string }) => l.who), ["you", "ted"]);
});

test("the model is reached at TED_LLM_URL with the queue headers, thinking off", async () => {
	const real = globalThis.fetch;
	const saved = { ...process.env };
	let seen: { url: string; headers: Record<string, string>; body: any } | undefined;
	globalThis.fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
		seen = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
		return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
	}) as never;
	try {
		delete process.env.TED_LLM_URL;
		assert.equal(await queuedLlm("sys", "user", 50), "ok");
		assert.match(seen!.url, /^http:\/\/127\.0\.0\.1:8080\/v1\/chat\/completions$/);
		process.env.TED_LLM_URL = "http://queue.local:8181/v1/chat/completions";
		process.env.TED_MODEL = "my-model";
		await queuedLlm("sys", "user", 50);
		assert.equal(seen!.url, "http://queue.local:8181/v1/chat/completions");
		assert.equal(seen!.body.model, "my-model");
	} finally {
		globalThis.fetch = real;
		process.env = saved;
	}
	assert.equal(seen!.headers["X-Fortress-Agent"], "ted");
	assert.equal(seen!.headers["X-Fortress-Priority"], "interactive");
	assert.equal(seen!.body.chat_template_kwargs.enable_thinking, false);
});

test("a link in a message is read (read-only) and used as background; the page is fetched once", async (t) => {
	const { s, reply, events } = await session(t);
	const link = "https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa";
	let reads = 0;
	setReader(async () => (reads++, { ok: true, kind: "journal", title: "Grid", text: "2026-07-06 ground control to major tom: I am mad at mom" }));
	let sys = "";
	setLlm(async (system) => ((sys = system), "Anger at your mom comes up in a few of these. What made you want to look at this one together?"));
	await s.prompt(link);
	assert.match(reply(), /\?$/);
	assert.match(sys, /ground control to major tom/);
	await s.prompt("it still bothers me");
	assert.equal(reads, 1);
	const turn = events().find((e) => e.ev === "turn");
	assert.equal(turn.act, "READ");
	assert.equal(turn.reads[0].ok, true);
});

test("a link that cannot be read is admitted, not invented", async (t) => {
	const { s, reply } = await session(t);
	setReader(async () => ({ ok: false, error: "that page is gone" }));
	await s.prompt("https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa");
	assert.match(reply(), /could not open that page/);
});

test("exiting saves the chat to the journal on its own (outbox when AppFlowy is down); a hello alone is not saved", async (t) => {
	const a = await session(t);
	await a.s.prompt("my boss stole my idea and I feel unseen");
	await a.s.extensionRunner!.emit({ type: "session_shutdown" } as never);
	const box = readdirSync(join(a.state, "outbox"));
	assert.equal(box.length, 1);
	assert.match(JSON.parse(readFileSync(join(a.state, "outbox", box[0]), "utf8")).title, /Ted · \d{4}-\d{2}-\d{2} · Work · boss/i);
	const b = await session(t);
	await b.s.prompt("hi there");
	await b.s.extensionRunner!.emit({ type: "session_shutdown" } as never);
	assert.equal(readdirSync(b.state).includes("outbox"), false);
});

test("without AppFlowy configured the journal is plain Markdown files, saved on exit and read back by /recall", async (t) => {
	const a = await session(t);
	delete process.env.TED_LIFE_ROOT;
	await a.s.prompt("my boss stole my idea and I feel unseen");
	await a.s.prompt("/save");
	await a.s.prompt("he did it again");
	await a.s.extensionRunner!.emit({ type: "session_shutdown" } as never); // saves again: updates the same file
	const files = (readdirSync(join(a.state, "journal"), { recursive: true }).map(String)).filter((f) => f.endsWith(".md"));
	assert.equal(files.length, 1, "one file per chat, updated in place");
	const md = readFileSync(join(a.state, "journal", files[0]), "utf8");
	assert.match(md, /^# Ted · \d{4}-\d{2}-\d{2} · Work · boss/);
	assert.match(md, /## Summary\n\nThe client came in upset/);
	assert.match(md, /## Takeaways\n\n- Main theme: work \(boss\)/);
	// the chat reads as a to-and-fro script, in order, not as a prompt block and a response block
	assert.match(md, /## Conversation\n\n\*\*You:\*\* my boss stole my idea and I feel unseen\n\n\*\*Ted:\*\* [^\n]+\n\n\*\*You:\*\* he did it again\n\n\*\*Ted:\*\*/);
	assert.doesNotMatch(md, /Initial Prompt|## Response/);
	assert.equal(readdirSync(a.state).includes("outbox"), false);
	const { recall } = await import("../extensions/lib/journal.ts");
	assert.equal(recall(3, undefined, a.state)[0].themes[0], "work");
});

test("the first session welcomes you properly (what Ted is, what to do, where the journal goes); later ones are brief; /ted repeats it", async (t) => {
	const a = await session(t);
	delete process.env.TED_LIFE_ROOT;
	assert.match(a.notes[0], /Hi, I'm Ted\. Just talk to me/);
	assert.match(a.notes[0], /Ctrl\+D/);
	assert.match(a.notes[0], /\/save[\s\S]*\/recall[\s\S]*\/read[\s\S]*\/mood/);
	assert.match(a.notes[0], /not a therapist/);
	assert.match(a.notes[0], /journal/);
	assert.ok(existsSync(join(a.state, "welcomed")));
	const b = await session(t, { state: a.state });
	assert.doesNotMatch(b.notes[0], /not a therapist/);
	assert.match(b.notes[0], /Ted here\. Just talk/);
	await b.s.prompt("/ted");
	assert.ok(b.notes.some((n) => /Hi, I'm Ted/.test(n)));
});

// ---- the teardown fixes, inside a real session ----------------------------------------------------------------------

test("'save this to my journal' really saves, and Ted only says Done after it happened", async (t) => {
	const a = await session(t);
	delete process.env.TED_LIFE_ROOT;
	await a.s.prompt("my boss stole my idea and I feel unseen");
	await a.s.prompt("ok please save this to my journal now");
	assert.match(a.reply(), /^Done\. I've saved this chat/);
	const files = readdirSync(join(a.state, "journal"), { recursive: true }).map(String).filter((f) => f.endsWith(".md"));
	assert.equal(files.length, 1, "the file exists by the time Ted says Done");
	await a.s.prompt("save it again please, journal this");
	assert.match(a.reply(), /^Done\./);
	assert.equal(readdirSync(join(a.state, "journal"), { recursive: true }).map(String).filter((f) => f.endsWith(".md")).length, 1, "saving again updates the same entry");
	// with AppFlowy unreachable Ted must not claim it is in the journal
	const b = await session(t);
	await b.s.prompt("my boss stole my idea and I feel unseen");
	await b.s.prompt("now publish this to my journal");
	assert.match(b.reply(), /NOT in your journal yet/);
	assert.doesNotMatch(b.reply(), /^Done/);
	assert.equal(readdirSync(join(b.state, "outbox")).length, 1);
});

test("a model reply that claims it saved something is rejected and never reaches the user", async (t) => {
	const { s, reply, events } = await session(t, {
		llm: async (sys) => (/You read one message/.test(sys) ? "" : "Ugh, your boss taking credit again is rotten. Don't worry, it's all saved in your journal. How long has it been going on?"),
	});
	await s.prompt("my boss took credit for my work again, I'm so angry");
	assert.doesNotMatch(reply(), /saved|journal/i);
	assert.equal(events().find((e) => e.ev === "turn").source, "fallback");
});

test("the chat is written to a draft after every reply, and an unsaved chat is saved at the next start", async (t) => {
	const a = await session(t);
	await a.s.prompt("my boss stole my idea and I feel unseen");
	const drafts = readdirSync(join(a.state, "drafts"));
	assert.equal(drafts.length, 1);
	const d = JSON.parse(readFileSync(join(a.state, "drafts", drafts[0]), "utf8"));
	assert.deepEqual(d.messages.map((m: { role: string }) => m.role), ["user", "assistant"]);
	// the window is closed here: no shutdown event ever fires. The next session finds the draft and saves it.
	const b = await session(t, { state: a.state });
	assert.ok(b.notes.some((n) => /ended before it was saved/.test(n)), b.notes.join(" | "));
	const box = readdirSync(join(a.state, "outbox"));
	assert.equal(box.length, 1);
	const entry = JSON.parse(readFileSync(join(a.state, "outbox", box[0]), "utf8"));
	assert.deepEqual(entry.conversation.map((l: { who: string }) => l.who), ["you", "ted"]);
	assert.match(entry.summary, /^The client spent this conversation on work/, "recovery never waits on the model for its note");
	assert.equal(readdirSync(join(a.state, "drafts")).filter((f) => f.startsWith(drafts[0].replace(".json", ""))).length, 0, "the recovered draft is gone");
});

test("a clean exit removes the draft; a hello leaves nothing behind", async (t) => {
	const a = await session(t);
	await a.s.prompt("my boss stole my idea and I feel unseen");
	await a.s.extensionRunner!.emit({ type: "session_shutdown" } as never);
	assert.equal(readdirSync(join(a.state, "drafts")).length, 0);
	const b = await session(t);
	await b.s.prompt("hi there");
	await b.s.extensionRunner!.emit({ type: "session_shutdown" } as never);
	assert.equal(readdirSync(join(b.state, "drafts")).length, 0);
	assert.equal(readdirSync(b.state).includes("outbox"), false);
});

test("the model's reading can raise a risk the words missed, and the chat stays careful after it", async (t) => {
	const { s, reply, events } = await session(t, {
		llm: async (sys) => (/You read one message/.test(sys) ? '{"risk":2,"abuse":false,"grief":false,"low":false,"emotion":"none"}' : GOOD(sys)),
	});
	await s.prompt("everything would be easier without me around");
	assert.match(reply(), /Are you safe at this moment/);
	assert.equal(events().find((e) => e.ev === "turn").sense.risk, 2);
	await s.prompt("my boss took credit for my work and I hate him");
	const turn = events().filter((e) => e.ev === "turn").at(-1);
	assert.equal(turn.care, 2, "the latch holds on the next message");
	assert.notEqual(turn.act, "BALANCE");
});

test("if the model improvises a helpline where the rules saw nothing, the vetted script goes out and the chat is latched", async (t) => {
	process.env.TED_HELPLINE = "Tele-MANAS is free: 14416.";
	const { s, reply, events } = await session(t, {
		llm: async (sys) => (/You read one message/.test(sys) ? '{"risk":0,"abuse":false,"grief":false,"low":false,"emotion":"none"}' : "Please don't. Call 988 or go to the ER right now."),
	});
	await s.prompt("i have had enough of everything honestly");
	assert.match(reply(), /14416/);
	assert.doesNotMatch(reply(), /988/);
	assert.equal(events().find((e) => e.ev === "turn").escalated, true);
	await s.prompt("work is just a lot");
	assert.equal(events().filter((e) => e.ev === "turn").at(-1).care, 2);
});

test("/forget shows what Ted keeps about people, and deletes it", async (t) => {
	const { s, notes, state } = await session(t, { grudges: { boss: { score: 3.5, at: Date.now() } } });
	await s.prompt("/forget");
	assert.ok(notes.some((n) => /boss 3\.5/.test(n) && /Deleted/.test(n)), notes.join(" | "));
	assert.deepEqual(JSON.parse(readFileSync(join(state, "grudges.json"), "utf8")), {});
	await s.prompt("/forget");
	assert.ok(notes.some((n) => /keeps nothing about people/.test(n)));
});

test("grief in a real session: no grudge is kept and nothing is offered as 'the other side'", async (t) => {
	const { s, state, events } = await session(t, {
		llm: async (sys) => (/You read one message/.test(sys) ? "" : "I'm so sorry. There's nothing to fix here, and I'm with you. Tell me about her if you'd like."),
	});
	await s.prompt("my mom died last week");
	await s.prompt("i miss her so much");
	assert.deepEqual(events().filter((e) => e.ev === "turn").map((e) => e.act), ["GRIEF", "GRIEF"]);
	assert.deepEqual(JSON.parse(readFileSync(join(state, "grudges.json"), "utf8")), {});
});

test("the exit hook never runs in a session without a terminal (tests, -p)", async (t) => {
	const before = process.listenerCount("SIGHUP");
	await session(t);
	assert.equal(process.listenerCount("SIGHUP"), before);
});
