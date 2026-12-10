/** Read-only access to the AppFlowy journal: pages Ted may use as background. Only ted_read.py is called; it cannot write. */
import { execFile } from "node:child_process";
import { join } from "node:path";

export interface Page {
	ok: boolean;
	kind?: string;
	title?: string;
	text?: string;
	error?: string;
}
export type Reader = (arg: string) => Promise<Page>;

const SCRIPT = join(import.meta.dirname ?? ".", "..", "..", "ted_read.py");

export const readPage: Reader = (arg) =>
	new Promise((resolve) => {
		if (!process["env"].TED_LIFE_ROOT) return resolve({ ok: false, error: "reading pages needs an AppFlowy journal: set TED_LIFE_ROOT (see the README)" });
		execFile("python3", [SCRIPT, arg], { timeout: 60_000, maxBuffer: 4_000_000, env: process["env"] }, (err, stdout) => {
			if (err && !stdout) return resolve({ ok: false, error: "the journal reader did not answer" });
			try {
				resolve(JSON.parse(stdout) as Page);
			} catch {
				resolve({ ok: false, error: "the journal reader gave an unreadable answer" });
			}
		});
	});

const LINK = /https?:\/\/[^\s<>"']+\/app\/[0-9a-f-]{36}\/[0-9a-f-]{36}[^\s<>"']*/gi;
export const linksIn = (t: string): string[] => [...new Set(t.match(LINK) ?? [])];

/** Background block for the model: what the pages say, capped, clearly marked as the user's own writing. */
export function background(pages: { title?: string; kind?: string; text?: string }[], cap = 6000): string {
	let left = cap;
	const parts: string[] = [];
	for (const p of pages.slice(0, 3)) {
		const body = (p.text ?? "").slice(0, Math.max(0, left));
		if (!body) break;
		parts.push(`[${p.kind ?? "page"}: ${p.title ?? "untitled"}]\n${body}`);
		left -= body.length;
	}
	return parts.join("\n\n");
}
