/**
 * The session note: a short, third-person summary of the chat, the way a thoughtful counselor would jot it down
 * ("The client came in worried about..."). The model writes it, the same way it writes replies: under rules that code
 * checks (third person only, no diagnoses, grounded in what was actually said, a length that fits the conversation),
 * with one retry, and a written fallback built from the engine's own memory if the model is down or keeps failing.
 */
import { contentWords } from "./lexicon.ts";
import type { Line } from "./journal.ts";
import type { Llm } from "./render.ts";

export interface Facts {
	themes: string[]; // most to least discussed, plain words ("work", "your relationship")
	emotions: string[];
	person: string; // who the talk was mostly about, "" if nobody
	ownedPart: boolean; // the person named their own share of it
	openQuestion: string; // the last question Ted asked: a thread to return to
}

export interface Note {
	text: string;
	source: "llm" | "fallback";
	tries: string[][]; // the violations of each attempt
}

const wc = (s: string) => (s.match(/[A-Za-z0-9']+/g) ?? []).length;

/** How long the note should be: more conversation, more to say. */
export function noteRange(turns: Line[]): { min: number; target: number; max: number } {
	const you = turns.filter((t) => t.who === "you");
	const words = you.reduce((n, t) => n + wc(t.text), 0);
	const target = Math.max(45, Math.min(170, 35 + you.length * 12 + Math.round(words / 12)));
	return { min: Math.round(target * 0.5), target, max: Math.round(target * 1.55) };
}

const DIAGNOSIS = /\b(depress(ion|ed disorder)|bipolar|ptsd|adhd|ocd|schizo\w*|borderline|anxiety disorder|panic disorder|disorder|diagnos\w*|clinical(ly)?|symptoms? of|suffers? from|patient)\b/i;

/** The checkable rules for a note. Returns what it breaks (empty = fine). */
export function checkNote(text: string, turns: Line[]): string[] {
	const v: string[] = [];
	const t = text.trim();
	const r = noteRange(turns);
	const n = wc(t);
	if (!t) return ["empty"];
	if (n > r.max) v.push(`too long: ${n} words, about ${r.target} is right (at most ${r.max})`);
	if (n < r.min) v.push(`too thin: ${n} words, about ${r.target} is right`);
	const unquoted = t.replace(/"[^"]*"|“[^”]*”/g, "");
	const pronoun = unquoted.match(/\b(I|I'm|I've|I'll)\b|\b(you|your|you're|we|my|me|us|our)\b/i);
	if (pronoun) v.push(`third person only: no "${pronoun[0]}". Say "the client" and "they", and "Ted"`);
	if (DIAGNOSIS.test(t)) v.push("no diagnoses or clinical labels: describe what was said and felt, not conditions");
	if (/^\s*([-*•]|\d+[.)])\s/m.test(t)) v.push("no lists: short plain paragraphs");
	if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t)) v.push("no emojis");
	if (/\b(as an ai|language model)\b/i.test(t)) v.push("write the note, not a disclaimer");
	if (!/\bclient\b/i.test(t)) v.push('refer to the person as "the client"');
	const said = new Set(contentWords(turns.filter((x) => x.who === "you").map((x) => x.text).join(" ")));
	const used = contentWords(t).filter((w) => said.has(w));
	if (said.size >= 4 && new Set(used).size < 2) v.push("stay with what was actually said: use the client's own subjects");
	return v;
}

const SYSTEM = (turns: Line[], f: Facts) => {
	const r = noteRange(turns);
	return [
		"You write the short session note a thoughtful counselor would jot down after a conversation, in the third person.",
		'Call the person "the client" (then "they"). Call the companion "Ted". Never use I, you, we, my or your outside quotation marks.',
		`Write one or two short paragraphs of about ${r.target} words (between ${r.min} and ${r.max}), in plain, kind, matter-of-fact English. Cover: what the client came in with; how they seemed, in the feelings they themselves named; what they worked out, avoided or pushed back on; what Ted offered and how it landed; and one thread worth returning to next time.`,
		"Use only what the conversation shows. Do not invent details, do not diagnose or use clinical labels, do not give advice to the reader, no lists, no headings.",
		`Notes from the rules engine (true, may help): subjects ${f.themes.join(", ") || "general"}; feelings ${f.emotions.join(", ") || "not clear"}; ${f.person ? `mostly about their ${f.person}; ` : ""}${f.ownedPart ? "the client acknowledged their own part. " : ""}${f.openQuestion ? `last open question from Ted: "${f.openQuestion}"` : ""}`,
		"Reply with the note only.",
	].join("\n");
};

/** The written fallback: plain sentences built from the engine's memory. */
export function fallbackNote(turns: Line[], f: Facts): string {
	const subject = f.themes.length ? f.themes.slice(0, 2).join(" and ") : "what was on their mind";
	const feel = f.emotions.length ? f.emotions.slice(0, 3).join(" and ") : "";
	const parts = [
		`The client spent this conversation on ${subject}${f.person ? `, mostly about their ${f.person}` : ""}.${feel ? ` The feelings that came up were ${feel}.` : ""}`,
		f.ownedPart ? "They acknowledged their own part in it, which takes some honesty." : "",
		"Ted listened, offered another way to look at it, and tried not to pile on questions.",
		f.openQuestion ? `One question was left open for next time: "${f.openQuestion}"` : "",
	];
	return parts.filter(Boolean).join(" ");
}

export async function sessionNote(turns: Line[], f: Facts, llm: Llm | undefined): Promise<Note> {
	const tries: string[][] = [];
	if (llm && turns.some((t) => t.who === "you")) {
		const script = turns.slice(-40).map((t) => `${t.who === "you" ? "CLIENT" : "TED"}: ${t.text}`).join("\n").slice(-6000);
		let note = "";
		for (let n = 1; n <= 2; n++) {
			let out = "";
			try {
				out = (await llm(SYSTEM(turns, f), `${script}${note}\n\nSESSION NOTE:`, Math.min(600, noteRange(turns).max * 3))).trim().replace(/^(session )?note:\s*/i, "");
			} catch {
				tries.push(["model unavailable"]);
				break;
			}
			const v = checkNote(out, turns);
			tries.push(v);
			if (!v.length) return { text: out, source: "llm", tries };
			note = `\n\n(Your last note broke these rules: ${v.join("; ")}. Write it again so it follows them.)`;
		}
	}
	return { text: fallbackNote(turns, f), source: "fallback", tries };
}
