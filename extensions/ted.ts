/**
 * Ted: a local journaling companion on pi, driven by a deterministic engine (lib/engine.ts).
 *
 * pi is the shell (terminal UI, sessions, commands). The "model" pi talks to is the engine registered below as
 * provider `ted`: for each user turn it replays the conversation through the rules, renders the plan, and only asks
 * the local LLM for the two open sentences a plan leaves (lib/render.ts), checking what comes back.
 * Commands: /mood /save /recall. Journal: AppFlowy through apollo_life (lib/journal.ts). Logs: lib/log.ts.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type AssistantMessage, type Context, createAssistantMessageEventStream, type Model } from "@mariozechner/pi-ai";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { BASELINE, DIAL_NAMES, type Dials, facts, replay, summarize } from "./lib/engine.ts";
import type { Grudges } from "./lib/guard.ts";
import { type DraftMsg, flush, type Line, lifeRoot, readDrafts, recall, removeDraft, save, stateDir, writeDraft } from "./lib/journal.ts";
import { fallbackNote, sessionNote } from "./lib/note.ts";
import { background, linksIn, type Page, readPage, type Reader } from "./lib/read.ts";
import { perceive, type Sense } from "./lib/lexicon.ts";
import { type LogEvent, makeLogger } from "./lib/log.ts";
import { type Llm, render, type Turn } from "./lib/render.ts";
import { sense as readSense } from "./lib/sense.ts";

type Msg = { role: string; content: unknown; timestamp?: number };
type Where = "appflowy" | "outbox" | "local" | "skip";
type Saved = { ref?: string; turns: number; msgs: number }; // the journal row a chat wrote, and how much of the chat it covers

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
export const queuedLlm: Llm = async (system, user, maxTokens, opts) => {
	const url = process["env"].TED_LLM_URL ?? "http://127.0.0.1:8080/v1/chat/completions";
	const r = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json", "X-Fortress-Agent": "ted", "X-Fortress-Priority": "interactive" },
		body: JSON.stringify({ model: process["env"].TED_MODEL ?? "ted", max_tokens: maxTokens, temperature: opts?.temperature ?? 0.7, messages: [{ role: "system", content: system }, { role: "user", content: user }], chat_template_kwargs: { enable_thinking: false } }),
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
		"Hi, I'm Ted. Just talk to me. I'm a program on your computer, not a person, and not a therapist.",
		"  - I listen, I tell you what I really think, and I keep it short unless you need more.",
		`  - When you leave (Ctrl+D), I save our chat to ${dest}: a short note plus the conversation. If the window closes by accident, I save it next time.`,
		"  - Optional commands: /save saves now   /recall shows past chats   /read <link> lets me read a page of your journal   /mood shows my mood   /forget wipes what I keep about people   /ted shows this again",
		"Everything stays on this computer. If you are ever in danger, call your local emergency number, and please talk to a real person too.",
	].join("\n");
}

const chatOf = (messages: Msg[]): DraftMsg[] =>
	messages
		.filter((m) => (m.role === "user" || m.role === "assistant") && textOf(m.content).trim())
		.map((m) => ({ role: m.role as "user" | "assistant", text: textOf(m.content), at: m.timestamp ?? Date.now() }));

/** The question Ted really asked last, if his latest reply ended with one: the thread left open. */
function openQuestion(chat: DraftMsg[]): string {
	const last = [...chat].reverse().find((m) => m.role === "assistant");
	const qs = last && last.text.trimEnd().endsWith("?") ? last.text.match(/[^.?!\n]*\?/g) : null;
	return qs?.[qs.length - 1]?.trim() ?? "";
}

const localDate = (at: number): string => {
	const d = new Date(at);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Cannot be reloaded twice: the process-level hooks that save an unsaved chat when the window is closed or the process is killed. */
let emergency: (() => void) | undefined;
let hooked = false;
function hookProcess(): void {
	if (hooked) return;
	hooked = true;
	process.on("exit", () => emergency?.());
	for (const sig of ["SIGHUP", "SIGTERM"] as const) {
		process.on(sig, () => {
			emergency?.();
			process.exit(sig === "SIGHUP" ? 129 : 143); // a handler cancels the default exit, so Ted exits himself once the chat is safe
		});
	}
}

export default function (pi: ExtensionAPI) {
	let log: (e: LogEvent) => void = () => undefined;
	let sessionId = "";
	let past: { title: string; themes: string[]; takeaways: string[] }[] = [];
	const pages = new Map<string, Page>(); // everything read this session, by link or by /read argument
	let saved: Saved = { ref: undefined, turns: 0, msgs: 0 };
	let finished = false; // the shutdown save ran: nothing left for the exit hook to do

	const readJsonFile = readJson;
	const savedFile = (id: string) => join(stateDir(), "seeds", `${id || "nosession"}.saved.json`);
	const sensesFile = (id: string) => join(stateDir(), "seeds", `${id || "nosession"}.sense.json`);
	const loadSenses = (id: string) => readJsonFile<Record<string, Sense | null>>(sensesFile(id), {});
	const storeSense = (id: string, i: number, v: Sense | null) => writeJson(sensesFile(id), { ...loadSenses(id), [String(i)]: v });
	const loadSaved = (id: string): Saved => ({ ...{ ref: undefined, turns: 0, msgs: 0 }, ...readJsonFile<Partial<Saved>>(savedFile(id), {}) });

	/** Grudge scores as the session started (decayed), so replaying a session never double-counts it. */
	const seedFor = (id: string): Grudges => {
		const file = join(stateDir(), "seeds", `${id || "nosession"}.json`);
		const seed = readJsonFile<Grudges | undefined>(file, undefined);
		if (seed) return seed;
		const now = readJsonFile<Grudges>(join(stateDir(), "grudges.json"), {});
		writeJson(file, now);
		return now;
	};

	const makeCtx = (dials: Dials) => (at: number) => ({ dials, hour: new Date(at).getHours(), past, helpline: process["env"].TED_HELPLINE || undefined, abuseLine: process["env"].TED_ABUSE_LINE || undefined });

	/** Replay a chat (with the model readings recorded for each message) through the rules. */
	function analyse(id: string, chat: DraftMsg[]) {
		const senses = loadSenses(id);
		const mine = chat.filter((m) => m.role === "user");
		const turns = mine.map((m, i) => ({ text: m.text, at: m.at, sense: senses[String(i)] ?? undefined }));
		const { mem, plan } = replay(turns, perceive, makeCtx(readDials()), seedFor(id));
		return { mem, plan, mine, turns };
	}

	/**
	 * Write (or update) a chat's journal entry. `quick` skips the model-written note (used when the window is closing or
	 * recovering an old chat) and uses the written fallback, so it never waits on anything.
	 */
	async function saveChat(id: string, chat: DraftMsg[], st: Saved, how: { auto: boolean; quick?: boolean }): Promise<Where> {
		const { mem, mine } = analyse(id, chat);
		if (!mine.length || chat.length === st.msgs) return "skip";
		const serious = mem.care > 0 || mem.abuse || mem.grief;
		if (how.auto && !serious && !Object.keys(mem.themes).length && !Object.keys(mem.emotions).length && mine.length < 3) return "skip"; // a hello is not a journal entry
		const asked = openQuestion(chat);
		const s = summarize(mem, asked);
		const conversation: Line[] = chat.map((m) => ({ who: m.role === "user" ? "you" : "ted", text: m.text }));
		const f = facts(mem, asked);
		const note = how.quick ? { text: fallbackNote(conversation, f), source: "fallback" as const, tries: [] as string[][] } : await sessionNote(conversation, f, llm);
		const r = save({ title: `Ted · ${localDate(chat[0]?.at ?? Date.now())} · ${s.topic}`, summary: note.text, takeaways: s.takeaways, conversation }, st.ref);
		if (r.where !== "outbox") {
			st.ref = r.ref ?? st.ref;
			st.turns = mine.length;
			st.msgs = chat.length;
			writeJson(savedFile(id), st); // a resumed session updates the same entry
		}
		log({ ev: "command", name: how.quick ? "autosave-quick" : how.auto ? "autosave" : "save", result: r.where, title: s.topic, takeaways: s.takeaways, ref: r.ref, note: { source: note.source, tries: note.tries, words: note.text.split(/\s+/).length } });
		return r.where;
	}

	async function respond(context: Context): Promise<{ text: string; meta: LogEvent }> {
		const raw = context.messages as unknown as Msg[];
		const chat = chatOf(raw);
		const mine = chat.filter((m) => m.role === "user");
		const history: Turn[] = chat.slice(0, -1).map((m) => ({ role: m.role === "user" ? "user" : "ted", text: m.text }));
		const i = mine.length - 1;
		// The model's reading of this message, beside the word lists. Recorded, so the session always replays the same way.
		const senses = loadSenses(sessionId);
		if (i >= 0 && !(String(i) in senses)) storeSense(sessionId, i, (await readSense(mine[i].text, history, llm)) ?? null);
		const { mem, plan } = analyse(sessionId, chat);
		if (!plan) return { text: "I'm here. What's on your mind?", meta: { ev: "turn", rule: "none" } };
		const t0 = Date.now();
		let out: Awaited<ReturnType<typeof render>> | { text: string; source: "script"; attempts: []; length: undefined; ask: undefined; escalated?: undefined };
		if (plan.act === "SAVE") {
			// The only place Ted says something is saved, and only after it really was.
			const where = await saveChat(sessionId, chat, saved, { auto: false });
			const text =
				where === "appflowy" ? "Done. I've saved this chat to your journal, and I'll update the same entry if we keep talking."
				: where === "local" ? `Done. I've saved this chat in your journal folder (${join(stateDir(), "journal").replace(homedir(), "~")}), and I'll update the same entry if we keep talking.`
				: where === "outbox" ? "I couldn't reach your AppFlowy just now, so it is NOT in your journal yet. I've kept it safe on this computer and I'll send it the next time you open me."
				: "That's already saved: nothing new since the last time.";
			out = { text, source: "script", attempts: [], length: undefined, ask: undefined };
		} else {
			const wanted = mine.flatMap((t) => linksIn(t.text)).filter((u) => !pages.has(u));
			await Promise.all(wanted.map(async (u) => pages.set(u, await reader(u))));
			const bg = background([...pages.values()].filter((p) => p.ok));
			out = await render(plan, llm, history, bg);
			if (out.escalated) storeSense(sessionId, i, { risk: 2, abuse: false, grief: false, low: false, emotion: "none" }); // the model saw a risk the words missed: from now on this chat is on the safe path
		}
		const global = readJsonFile<Grudges>(join(stateDir(), "grudges.json"), {});
		const seed = seedFor(sessionId);
		for (const [who, g] of Object.entries(mem.grudge)) if (JSON.stringify(g) !== JSON.stringify(seed[who])) global[who] = g;
		writeJson(join(stateDir(), "grudges.json"), global);
		return {
			text: out.text,
			meta: {
				ev: "turn", turn: plan.turn, rule: plan.rule, act: plan.act, why: plan.why, person: plan.person, theme: plan.theme, tone: plan.tone,
				features: { ...plan.features, text: undefined }, sense: loadSenses(sessionId)[String(i)] ?? null, care: mem.care, abuse: mem.abuse, grief: mem.grief, modes: mem.modes, refer: plan.refer, escalated: out.escalated,
				grudge: mem.grudge[plan.person]?.score ?? 0, dials: readDials(),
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
					try {
						// The chat so far goes to disk after every reply, so closing the window never loses it.
						writeDraft({ id: sessionId, updated: Date.now(), messages: [...chatOf(context.messages as unknown as Msg[]), { role: "assistant", text, at: Date.now() }] });
					} catch (e) {
						log({ ev: "error", where: "draft", error: String(e) });
					}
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
		saved = loadSaved(sessionId);
		finished = false;
		log = makeLogger(sessionId);
		const first = !existsSync(join(stateDir(), "welcomed"));
		ctx.ui.notify(first ? intro() : "Ted here. Just talk. (/ted for tips, Ctrl+D to leave and save the chat)", "info");
		if (first) writeJson(join(stateDir(), "welcomed"), { at: Date.now() });
		if (ctx.hasUI) {
			ctx.ui.setFooter(() => ({ render: (w: number) => ["  Ted · Ctrl+D saves your chat and leaves · /save saves now · /ted for help".slice(0, Math.max(0, w))], invalidate: () => undefined }));
			emergency = () => {
				if (finished) return;
				const d = readDrafts().find((x) => x.id === sessionId);
				if (d) void saveChat(sessionId, d.messages, saved, { auto: true, quick: true }); // no await inside quick: this runs to the end before the process exits
			};
			hookProcess();
		}
		// A chat that ended before it was saved (window closed, crash, power cut): save it now, from the draft.
		let recovered = 0;
		for (const d of readDrafts()) {
			if (d.id === sessionId) continue;
			try {
				const where = await saveChat(d.id, d.messages, loadSaved(d.id), { auto: true, quick: true });
				removeDraft(d.id);
				if (where !== "skip") recovered++;
			} catch (err) {
				log({ ev: "error", where: "recover", error: String(err) });
			}
		}
		if (recovered) ctx.ui.notify(`Your last chat ended before it was saved, so I saved it now (${recovered === 1 ? "one chat" : `${recovered} chats`}).`, "info");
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
			ctx.ui.notify(DIAL_NAMES.map((k) => `${k} ${Math.round(d[k])}`).join(" · ") + "\n(The dials only change how Ted sounds. They never decide safety, grief, or when he offers another view.)", "info");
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

	pi.registerCommand("forget", {
		description: "Show what Ted privately keeps about people you talked about, and delete it",
		handler: async (_a, ctx) => {
			const file = join(stateDir(), "grudges.json");
			const g = readJsonFile<Grudges>(file, {});
			const names = Object.entries(g);
			writeJson(file, {});
			try {
				for (const f of readdirSync(join(stateDir(), "seeds"))) if (f.endsWith(".json") && !f.endsWith(".saved.json") && !f.endsWith(".sense.json")) rmSync(join(stateDir(), "seeds", f), { force: true });
			} catch {
				/* no seeds yet */
			}
			log({ ev: "command", name: "forget", result: `${names.length} people` });
			ctx.ui.notify(
				names.length
					? `Ted keeps one private number per person you got angry about (so he can tell when venting is feeding anger): ${names.map(([n, v]) => `${n} ${v.score.toFixed(1)}`).join(", ")}. Deleted. Your saved journal entries are untouched.`
					: "Ted keeps nothing about people. (He keeps a private anger number per person you vent about, and there are none right now.)",
				"info",
			);
		},
	});

	pi.registerCommand("save", {
		description: "Write this chat to your AppFlowy Journal now (Ted also does it when you exit)",
		handler: async (_a, ctx) => {
			ctx.ui.notify("Writing your journal entry...", "info");
			const where = await saveChat(sessionId, chatOf(ctx.sessionManager.getBranch().flatMap((e: any) => (e.type === "message" ? [e.message] : []))), saved, { auto: false });
			ctx.ui.notify(where === "skip" ? "Nothing new to save." : where === "appflowy" ? "Saved to your AppFlowy Journal." : where === "local" ? "Saved to your journal folder." : "AppFlowy is not reachable: kept in the outbox, I will resend next session.", where === "outbox" ? "warning" : "info");
		},
	});

	pi.on("session_shutdown", async (_e, ctx) => {
		if (process["env"].TED_AUTOSAVE === "0") return;
		const chat = chatOf(ctx.sessionManager.getBranch().flatMap((e: any) => (e.type === "message" ? [e.message] : [])));
		try {
			const where = await saveChat(sessionId, chat, saved, { auto: true });
			removeDraft(sessionId); // saved, in the outbox, or a hello that needs no entry: the draft is done
			finished = true;
			if (where !== "skip") ctx.ui.notify(where !== "outbox" ? "Saved this chat to your journal." : "AppFlowy is not reachable: kept in the outbox.", "info");
		} catch (err) {
			log({ ev: "error", where: "shutdown-save", error: String(err) }); // the draft stays, and the next start saves it
		}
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
