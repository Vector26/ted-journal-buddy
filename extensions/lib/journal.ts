/**
 * Journal bridge. With TED_LIFE_ROOT set, entries go to an AppFlowy Journal database through the apollo_life tools
 * (kind llm_therapy). Without it, they are plain Markdown files under <state>/journal/YYYY/MM/DD/, so Ted works anywhere.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** One line of the chat, in the order it happened. */
export interface Line {
	who: "you" | "ted";
	text: string;
}

export interface Entry {
	title: string;
	summary: string; // a third-person session note
	takeaways: string[];
	conversation: Line[]; // to and fro, as it was said
}

const NOTE_FOOTER = "_Written automatically by Ted, a journaling companion. It is a note to self, not a clinical record._";

/** "**You:** ..." and "**Ted:** ..." as separate paragraphs, so the back-and-forth reads like a script. */
export const formatConversation = (c: Line[]): string => c.map((l) => `**${l.who === "you" ? "You" : "Ted"}:** ${l.text.trim()}`).join("\n\n");

/** Entries saved before this layout had prompt/response blocks: fold them into the conversation so they still send. */
function normalize(e: any): Entry {
	if (Array.isArray(e.conversation)) return e as Entry;
	return { title: e.title, summary: e.summary ?? "", takeaways: e.takeaways ?? [], conversation: [{ who: "you", text: String(e.prompt ?? "") }, { who: "ted", text: String(e.response ?? "") }].filter((l) => l.text) };
}

/** Runs `python3 -m apollo_life <tool> <op>` with JSON on stdin; injectable so tests need no AppFlowy. */
export type Runner = (tool: string, op: string, args: object) => { ok: boolean; data?: any; error?: string };

/** Read at call time, so tests and wrappers can redirect it (a load-time constant once let a test write to the real journal). */
export const lifeRoot = (): string | undefined => process["env"].TED_LIFE_ROOT || undefined;
export const stateDir = () => process["env"].TED_STATE ?? join(homedir(), ".local/state/ted");

export const run: Runner = (tool, op, args) => {
	const p = spawnSync("python3", ["-m", "apollo_life", tool, op], { cwd: lifeRoot() ?? ".", input: JSON.stringify(args), encoding: "utf8", timeout: 90_000 });
	if (p.error || !p.stdout) return { ok: false, error: String(p.error ?? p.stderr ?? "no output").slice(0, 200) };
	try {
		return JSON.parse(p.stdout);
	} catch {
		return { ok: false, error: "unreadable answer from AppFlowy tools" };
	}
};

let seq = 0; // keeps same-millisecond entries in order
/** AppFlowy layout: Summary (the page body), then Takeaways, then the Conversation. */
const toArgs = (e: Entry) => ({ kind: "llm_therapy", title: e.title, sections: { body: `## Summary\n\n${e.summary}\n\n${NOTE_FOOTER}`, takeaways: e.takeaways, conversation: formatConversation(e.conversation) } });

const p2 = (n: number) => String(n).padStart(2, "0");
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "chat";

/** The plain-file journal: one Markdown file per chat, rewritten in place when the same chat is saved again. */
function saveLocal(e: Entry, ref: string | undefined, dir: string): { where: "local"; ref: string } {
	const now = new Date();
	const file = ref ?? join(dir, "journal", String(now.getFullYear()), p2(now.getMonth() + 1), p2(now.getDate()), `${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}-${slug(e.title)}.md`);
	mkdirSync(join(file, ".."), { recursive: true });
	writeFileSync(file, `# ${e.title}\n\n## Summary\n\n${e.summary}\n\n${NOTE_FOOTER}\n\n## Takeaways\n\n${e.takeaways.map((t) => `- ${t}`).join("\n")}\n\n## Conversation\n\n${formatConversation(e.conversation)}\n`);
	return { where: "local", ref: file };
}

const defaultRunner = (): Runner | undefined => (lifeRoot() ? run : undefined);

/** Write the entry (create it, or update the one this session already made). If AppFlowy is configured but fails, keep it in the outbox so nothing said is lost. */
export function save(e: Entry, ref?: string, runner: Runner | undefined = defaultRunner(), dir = stateDir()): { where: "appflowy" | "outbox" | "local"; ref?: string } {
	if (!runner) return saveLocal(e, ref, dir);
	// An update also blanks the old prompt/response sections, so a row written in the earlier layout is rewritten whole, not appended to.
	const r = ref ? runner("journal", "update", { ref, new_title: e.title, sections: { ...toArgs(e).sections, prompt: "", response: "" } }) : runner("journal", "create", toArgs(e));
	if (r.ok) return { where: "appflowy", ref: ref ?? (r.data?.ref as string | undefined) };
	const box = join(dir, "outbox");
	mkdirSync(box, { recursive: true });
	writeFileSync(join(box, `${Date.now()}-${String(seq++).padStart(4, "0")}.json`), JSON.stringify(e));
	return { where: "outbox" };
}

// ---- Drafts: the chat so far, written after every reply, so closing the window never loses it ------------------------

export interface DraftMsg {
	role: "user" | "assistant";
	text: string;
	at: number;
}
export interface Draft {
	id: string;
	updated: number;
	messages: DraftMsg[];
}

const draftDir = (dir: string) => join(dir, "drafts");

/** Written atomically (temp file, then rename), so a kill in the middle never leaves half a draft. */
export function writeDraft(d: Draft, dir = stateDir()): void {
	mkdirSync(draftDir(dir), { recursive: true });
	const file = join(draftDir(dir), `${d.id}.json`);
	writeFileSync(`${file}.tmp`, JSON.stringify(d));
	renameSync(`${file}.tmp`, file);
}

export function readDrafts(dir = stateDir()): Draft[] {
	try {
		return readdirSync(draftDir(dir))
			.filter((f) => f.endsWith(".json"))
			.flatMap((f) => {
				try {
					return [JSON.parse(readFileSync(join(draftDir(dir), f), "utf8")) as Draft];
				} catch {
					return []; // a damaged draft is skipped, never fatal
				}
			});
	} catch {
		return [];
	}
}

export const removeDraft = (id: string, dir = stateDir()): void => rmSync(join(draftDir(dir), `${id}.json`), { force: true });

/** Retry every outbox entry once, oldest first; returns how many went through. */
export function flush(runner: Runner | undefined = defaultRunner(), dir = stateDir()): number {
	if (!runner) return 0;
	const box = join(dir, "outbox");
	let files: string[] = [];
	try {
		files = readdirSync(box)
			.filter((f) => f.endsWith(".json"))
			.sort();
	} catch {
		return 0;
	}
	let sent = 0;
	for (const f of files) {
		const e = normalize(JSON.parse(readFileSync(join(box, f), "utf8")));
		if (!runner("journal", "create", toArgs(e)).ok) break; // still down: keep the rest, in order
		rmSync(join(box, f));
		sent++;
	}
	return sent;
}

/** "Takeaways" section of an llm_therapy body, as bullet strings. */
export function takeawaysOf(body: string): string[] {
	const m = /#+\s*Takeaways\s*\n+([\s\S]*?)(?:\n---|\n#|$)/i.exec(body);
	return m
		? m[1]
				.split("\n")
				.map((l) => l.replace(/^\s*[-•*]\s*/, "").trim())
				.filter(Boolean)
		: [];
}

/** The newest Markdown journal files, newest first. */
function localFiles(dir: string): string[] {
	const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? walk(join(d, x.name)) : x.name.endsWith(".md") ? [join(d, x.name)] : []));
	try {
		return walk(join(dir, "journal")).sort().reverse();
	} catch {
		return [];
	}
}

const themesOf = (takeaways: string[]) => takeaways.flatMap((t) => /^Main theme: (\w+)/.exec(t)?.[1] ?? []);

/** Takeaways of the last `n` Ted sessions, newest first (read-only). Empty when the journal is unavailable. */
export function recall(n = 3, runner: Runner | undefined = defaultRunner(), dir = stateDir()): { title: string; themes: string[]; takeaways: string[] }[] {
	if (!runner) {
		return localFiles(dir).slice(0, n).map((f) => {
			const body = readFileSync(f, "utf8");
			const takeaways = takeawaysOf(body);
			return { title: /^# (.*)$/m.exec(body)?.[1] ?? f, themes: themesOf(takeaways), takeaways };
		});
	}
	const l = runner("journal", "list", { tag: "LLM Therapy", mine: true, limit: 100 }); // the list is unordered: sort here
	if (!l.ok) return [];
	const rows = ((l.data?.rows ?? []) as { ref: string; title: string; Created?: string }[])
		.sort((a, b) => String(b.Created ?? "").localeCompare(String(a.Created ?? "")))
		.slice(0, n);
	return rows.flatMap((r) => {
		const g = runner("journal", "get", { ref: r.ref });
		if (!g.ok) return [];
		const takeaways = takeawaysOf(String(g.data?.body ?? ""));
		return [{ title: r.title, themes: themesOf(takeaways), takeaways }];
	});
}
