/**
 * Ted: a local journaling companion on pi, driven by a deterministic engine (lib/engine.ts).
 *
 * pi is the shell (terminal UI, sessions, commands). The "model" pi talks to is the engine registered below as
 * provider `ted`: for each user turn it replays the conversation through the rules, renders the plan, and only asks
 * the local LLM for the two open sentences a plan leaves (lib/render.ts), checking what comes back.
 * Commands: /mood /save /recall. Journal: AppFlowy through apollo_life (lib/journal.ts). Logs: lib/log.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type AssistantMessage, type Context, createAssistantMessageEventStream, type Model } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { BASELINE, DIAL_NAMES, type Dials, facts, replay, summarize } from "./lib/engine.ts";
import type { Grudges } from "./lib/guard.ts";
import { flush, type Line, lifeRoot, recall, save, stateDir } from "./lib/journal.ts";
import { sessionNote } from "./lib/note.ts";
import { background, linksIn, type Page, readPage, type Reader } from "./lib/read.ts";
import { perceive } from "./lib/lexicon.ts";
import { type LogEvent, makeLogger } from "./lib/log.ts";
import { type Llm, render, type Turn } from "./lib/render.ts";

type Msg = { role: string; content: unknown; timestamp?: number };

const textOf = (c: unknown): string =>
	typeof c === "string" ? c : Array.isArray(c) ? c.filter((b: { type?: string }) => b?.type === "text").map((b: { text?: string }) => b.text ?? "").join("\n") : "";

export function readDials(): Dials {
	try {
		const s = JSON.parse(readFileSync(join(stateDir(), "mood.json"), "utf8"));
		const out = { ...BASELINE };
		for (const k of DIAL_NAMES) {
			const v = Number(s.pinned?.[k] ?? s.dials?.[k]);
			if (Number.isFinite(v)) out[k] = Math.max(0, Math.min(100, v));
		}
		return out;
	} catch {
		return { ...BASELINE }; // no tick yet or unreadable: Ted's baseline
	}
}

const readJson = <T>(file: string, dflt: T): T => {
	try {
		return JSON.parse(readFileSync(file, "utf8")) as T;
	} catch {
		return dflt;
	}
};
const writeJson = (file: string, v: unknown) => {
	mkdirSync(join(file, ".."), { recursive: true });
	writeFileSync(file, JSON.stringify(v));
};

/**
 * The local model. Any OpenAI-compatible chat endpoint works (llama.cpp, Ollama, vLLM, a request queue...):
 * set TED_LLM_URL (default: llama.cpp's http://127.0.0.1:8080) and TED_MODEL if the server needs a model name.
 * The X-Fortress-* headers are only read by a request queue that shares one GPU between services (they mark
 * Ted as a person waiting on a reply); every other server ignores them.
 */
export const queuedLlm: Llm = async (system, user, maxTokens) => {
	const url = process["env"].TED_LLM_URL ?? "http://127.0.0.1:8080/v1/chat/completions";
	const r = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-Fortress-Agent": "ted", "X-Fortress-Priority": "interactive" },
		body: JSON.stringify({ model: process["env"].TED_MODEL ?? "ted", max_tokens: maxTokens, temperature: 0.7, messages: [{ role: "system", content: system }, { role: "user", content: user }], chat_template_kwargs: { enable_thinking: false } }),
		signal: AbortSignal.timeout(30_000),
	});
	if (!r.ok) throw new Error(`model ${r.status}`);
	return String((await r.json()).choices?.[0]?.message?.content ?? "");
};
let llm: Llm | undefined = queuedLlm;
export const setLlm = (f: Llm | undefined) => {
	llm = f;
};
let reader: Reader = readPage;
export const setReader = (f: Reader) => {
	reader = f;
};

/** The welcome: what Ted is, what to do, where the journal goes, and that he is not a therapist. */
export function intro(): string {
	const dest = lifeRoot() ? "your AppFlowy journal" : join(stateDir(), "journal").replace(homedir(), "~");
	return [
		"Hi, I'm Ted. Just talk to me, no commands needed.",
		"  - I listen, I tell you what I really think, and I keep it short unless you need more.",
		`  - When you leave (Ctrl+D), I save our chat to ${dest}: a short note plus the conversation.`,
		"  - /save saves now   /recall shows past chats   /read <link> lets me read a page of your journal   /mood shows my mood   /ted shows this again",
		"Everything stays on this computer. I'm a friend with a notebook, not a therapist. If things ever get heavy, please talk to a real person too.",
	].join("\n");
}

export default function (pi: ExtensionAPI) {
	let log: (e: LogEvent) => void = () => undefined;
	let sessionId = "";
	let past: { title: string; themes: string[]; takeaways: string[] }[] = [];
	const pages = new Map<string, Page>(); // everything read this session, by link or by /read argument
	let saved = { ref: undefined as string | undefined, turns: 0 }; // the journal row this session wrote, and how many of your messages it covers

	/** Grudge scores as the session started (decayed), so replaying a session never double-counts it. */
	const seedFor = (id: string): Grudges => {
		const file = join(stateDir(), "seeds", `${id || "nosession"}.json`);
		const seed = readJson<Grudges | undefined>(file, undefined);
		if (seed) return seed;
		const now = readJson<Grudges>(join(stateDir(), "grudges.json"), {});
		writeJson(file, now);
		return now;
	};

	async function respond(context: Context): Promise<{ text: string; meta: LogEvent }> {
		const turns = (context.messages as unknown as Msg[]).filter((m) => m.role === "user").map((m) => ({ text: textOf(m.content), at: m.timestamp ?? Date.now() }));
		const dials = readDials();
		const seed = seedFor(sessionId);
		const { mem, plan } = replay(turns, perceive, (at) => ({ dials, hour: new Date(at).getHours(), past }), seed);
		if (!plan) return { text: "I'm here. What's on your mind?", meta: { ev: "turn", rule: "none" } };
		const t0 = Date.now();
		const wanted = turns.flatMap((t) => linksIn(t.text)).filter((u) => !pages.has(u));
		await Promise.all(wanted.map(async (u) => pages.set(u, await reader(u))));
		const bg = background([...pages.values()].filter((p) => p.ok));
		const all = (context.messages as unknown as Msg[]).filter((m) => m.role === "user" || m.role === "assistant");
		const history: Turn[] = all.slice(0, -1).map((m) => ({ role: m.role === "user" ? "user" : "ted", text: textOf(m.content) }));
		const out = await render(plan, llm, history, bg);
		const global = readJson<Grudges>(join(stateDir(), "grudges.json"), {});
		for (const [who, g] of Object.entries(mem.grudge)) if (JSON.stringify(g) !== JSON.stringify(seed[who])) global[who] = g;
		writeJson(join(stateDir(), "grudges.json"), global);
		return {
			text: out.text,
			meta: {
				ev: "turn", turn: plan.turn, rule: plan.rule, act: plan.act, why: plan.why, person: plan.person, theme: plan.theme, tone: plan.tone,
				features: { ...plan.features, text: undefined }, grudge: mem.grudge[plan.person]?.score ?? 0, dials,
				story: plan.story?.id, probe: plan.probeId ?? plan.probe, source: out.source, length: out.length, ask: out.ask, attempts: out.attempts, reads: [...pages].map(([k, p]) => ({ k: k.slice(-40), ok: p.ok, kind: p.kind, chars: p.text?.length ?? 0, error: p.error })), ms: Date.now() - t0,
			},
		};
	}

	pi.registerProvider("ted", {
		baseUrl: "http://127.0.0.1:0",
		apiKey: "none",
		api: "ted-engine" as never,
		models: [{ id: "engine", name: "Ted conversation engine", reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 131072, maxTokens: 2048 }],
		streamSimple: (model: Model<never>, context: Context) => {
			const stream = createAssistantMessageEventStream();
			const base = (): AssistantMessage => ({
				role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id,
				usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
				stopReason: "stop", timestamp: Date.now(),
			});
			(async () => {
				try {
					const { text, meta } = await respond(context);
					const lastUser = [...(context.messages as unknown as Msg[])].reverse().find((m) => m.role === "user");
					log({ ev: "user", text: textOf(lastUser?.content) });
					log(meta);
					const msg = { ...base(), content: [{ type: "text" as const, text }] };
					stream.push({ type: "start", partial: base() });
					stream.push({ type: "text_start", contentIndex: 0, partial: { ...base(), content: [{ type: "text", text: "" }] } });
					stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: msg });
					stream.push({ type: "text_end", contentIndex: 0, content: text, partial: msg });
					stream.push({ type: "done", reason: "stop", message: msg });
				} catch (e) {
					log({ ev: "error", where: "engine", error: String(e) });
					stream.push({ type: "error", reason: "error", error: { ...base(), stopReason: "error", errorMessage: String(e) } });
				}
				stream.end();
			})();
			return stream;
		},
	});

	pi.on("session_start", async (e, ctx) => {
		sessionId = ctx.sessionManager.getSessionId();
		saved = readJson(join(stateDir(), "seeds", `${sessionId}.saved.json`), saved);
		log = makeLogger(sessionId);
		const first = !existsSync(join(stateDir(), "welcomed"));
		ctx.ui.notify(first ? intro() : "Ted here. Just talk. (/ted for tips, Ctrl+D to leave and save the chat)", "info");
		if (first) writeJson(join(stateDir(), "welcomed"), { at: Date.now() });
		const sent = flush();
		if (sent) ctx.ui.notify(`Sent ${sent} earlier entr${sent === 1 ? "y" : "ies"} to AppFlowy.`, "info");
		past = recall(3);
		log({ ev: "session", reason: (e as { reason?: string }).reason, model: ctx.model?.id, dials: readDials(), recalled: past.map((p) => `${p.title}: ${p.takeaways.join("; ")}`).join(" | ") });
	});

	pi.on("message_end", async (e) => {
		const m = e.message as unknown as { role: string; content: unknown; stopReason?: string; errorMessage?: string };
		if (m.role === "assistant") log({ ev: "ted", text: textOf(m.content), ...(m.stopReason === "error" ? { error: m.errorMessage ?? "model error" } : {}) });
	});

	pi.registerCommand("mood", {
		description: "Show Ted's mood dials. /mood pin candor=80 holds a dial; /mood unpin; /mood random",
		handler: async (args, ctx) => {
			const a = args.trim();
			if (a) {
				const { spawnSync } = await import("node:child_process");
				const py = join(import.meta.dirname ?? ".", "..", "ted_mood.py");
				const p = spawnSync("python3", [py, ...a.split(/\s+/)], { encoding: "utf8" });
				if (p.status !== 0) return ctx.ui.notify((p.stderr || "mood command failed").trim(), "warning");
			}
			const d = readDials();
			log({ ev: "command", name: "mood", args: a, result: JSON.stringify(d) });
			ctx.ui.notify(DIAL_NAMES.map((k) => `${k} ${Math.round(d[k])}`).join(" · "), "info");
		},
	});

	pi.registerCommand("ted", {
		description: "Show what Ted can do",
		handler: async (_a, ctx) => ctx.ui.notify(intro(), "info"),
	});

	pi.registerCommand("recall", {
		description: "Show the takeaways from your last few chats with Ted",
		handler: async (_a, ctx) => {
			const p = recall(3);
			log({ ev: "command", name: "recall", result: `${p.length} sessions` });
			ctx.ui.notify(p.length ? p.map((x) => `${x.title}\n  - ${x.takeaways.join("\n  - ")}`).join("\n") : "Nothing saved yet (or AppFlowy is not reachable).", "info");
		},
	});

	/** Write (or update) this session's journal entry. Returns where it went, or "skip" when there is nothing worth keeping. */
	async function saveSession(ctx: { sessionManager: { getBranch(): any[] } }, auto: boolean): Promise<"appflowy" | "outbox" | "local" | "skip"> {
		const msgs = ctx.sessionManager.getBranch().flatMap((e) => (e.type === "message" && (e.message.role === "user" || e.message.role === "assistant") ? [{ role: e.message.role as string, text: textOf(e.message.content), at: (e.message as Msg).timestamp ?? Date.now() }] : []));
		const mine = msgs.filter((m) => m.role === "user");
		if (!mine.length || mine.length === saved.turns) return "skip";
		const { mem } = replay(mine.map((m) => ({ text: m.text, at: m.at })), perceive, (at) => ({ dials: readDials(), hour: new Date(at).getHours(), past }), seedFor(sessionId));
		if (auto && !Object.keys(mem.themes).length && !Object.keys(mem.emotions).length && mine.length < 3) return "skip"; // a hello is not a journal entry
		const s = summarize(mem);
		const conversation: Line[] = msgs.map((m) => ({ who: m.role === "user" ? "you" : "ted", text: m.text }));
		const note = await sessionNote(conversation, facts(mem), llm);
		const date = new Date().toISOString().slice(0, 10);
		const r = save({ title: `Ted · ${date} · ${s.topic}`, summary: note.text, takeaways: s.takeaways, conversation }, saved.ref);
		if (r.where !== "outbox") {
			saved = { ref: r.ref ?? saved.ref, turns: mine.length };
			writeJson(join(stateDir(), "seeds", `${sessionId}.saved.json`), saved); // a resumed session updates the same entry
		}
		log({ ev: "command", name: auto ? "autosave" : "save", result: r.where, title: s.topic, takeaways: s.takeaways, ref: r.ref, note: { source: note.source, tries: note.tries, words: note.text.split(/\s+/).length } });
		return r.where;
	}

	pi.registerCommand("save", {
		description: "Write this chat to your AppFlowy Journal now (Ted also does it when you exit)",
		handler: async (_a, ctx) => {
			ctx.ui.notify("Writing your journal entry...", "info");
			const where = await saveSession(ctx, false);
			ctx.ui.notify(where === "skip" ? "Nothing new to save." : where === "appflowy" ? "Saved to your AppFlowy Journal." : where === "local" ? "Saved to your journal folder." : "AppFlowy is not reachable: kept in the outbox, I will resend next session.", where === "outbox" ? "warning" : "info");
		},
	});

	pi.on("session_shutdown", async (_e, ctx) => {
		if (process["env"].TED_AUTOSAVE === "0") return;
		const where = await saveSession(ctx, true);
		if (where !== "skip") ctx.ui.notify(where !== "outbox" ? "Saved this chat to your journal." : "AppFlowy is not reachable: kept in the outbox.", "info");
	});

	pi.registerCommand("read", {
		description: "Let Ted read a page of your AppFlowy journal: /read <link>  or  /read <words from an entry's title>. Read-only.",
		handler: async (args, ctx) => {
			const a = args.trim();
			if (!a) return ctx.ui.notify("Usage: /read <AppFlowy link>  or  /read <words from an entry title>", "warning");
			const p = await reader(a);
			log({ ev: "command", name: "read", args: a.slice(-60), result: p.ok ? `${p.kind}: ${p.title} (${p.text?.length} chars)` : `failed: ${p.error}` });
			if (!p.ok) return ctx.ui.notify(`Could not read it: ${p.error}`, "warning");
			pages.set(a, p);
			ctx.ui.notify(`Read "${p.title}" (${p.kind}). I will keep it in mind for this chat.`, "info");
		},
	});
}
