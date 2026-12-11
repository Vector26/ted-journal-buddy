/**
 * The conversation engine: a pure, replayable state machine. No I/O, no model, no clock.
 *
 *   perceive (lexicon.ts)  ->  update Memory  ->  first matching RULE picks the dialogue ACT
 *   ->  modifiers (story, pattern, callback, joke, encouragement)  ->  Plan
 *
 * The Plan fixes what Ted does this turn and every piece of fixed text in the reply. The model (render.ts) is only
 * asked to write the two sentences a Plan leaves open, and its output is checked against rules there.
 * Because the whole state is a fold over the user's messages, a session can always be replayed from its log.
 */
import { type Grudges, resolvePerson, ventAbout } from "./guard.ts";
import {
	CALLBACK, CELEBRATE_LINES, CELEBRATE_PROBES, CHECKIN_SCRIPT, CLOSERS, CRISIS_SCRIPT, DECISION_PROBES, GREETINGS, JOIN, NEXT_STEPS, SHORT_REPLIES, OBSERVE,
	OWN_SHARE_PROBES, PROBES, type Probe, STORIES, type Story, THANKS_REPLIES, VALIDATE, BREAK_LINE, BRIDGES, pick,
} from "./library.ts";
import type { Emotion, Features, Theme } from "./lexicon.ts";

export const DIAL_NAMES = ["joy", "belief", "candor", "silliness", "anecdote", "empathy", "challenge"] as const;
export type Dials = Record<(typeof DIAL_NAMES)[number], number>;
export const BASELINE: Dials = { joy: 75, belief: 85, candor: 55, silliness: 50, anecdote: 60, empathy: 80, challenge: 45 };

export type Act = "CRISIS" | "CHECKIN" | "CLOSE" | "GREET" | "ACK" | "BREAK" | "CELEBRATE" | "CHAT" | "READ" | "HELP" | "STUCK" | "HYPE" | "DECISION" | "LISTEN" | "BALANCE" | "CHALLENGE" | "EXPLORE";

export interface Memory {
	turn: number;
	lastPerson: string;
	ventBy: Record<string, number>;
	themes: Record<string, number>;
	emotions: Record<string, number>;
	persons: Record<string, number>;
	usedProbes: string[];
	usedStories: string[];
	lastStoryTurn: number;
	lastObserveTurn: number;
	lastEncourageTurn: number;
	helpOpen: boolean; // they asked for help and have not yet said what with
	stuck: number; // consecutive "I don't know" messages
	selfBlame: number;
	probesAsked: number;
	callbackUsed: boolean;
	lastProbe: string;
	grudge: Grudges;
}

export const emptyMemory = (grudge: Grudges = {}): Memory => ({
	turn: 0, lastPerson: "", ventBy: {}, themes: {}, emotions: {}, persons: {}, usedProbes: [], usedStories: [], lastStoryTurn: -99, lastObserveTurn: -99, lastEncourageTurn: -99, helpOpen: false, stuck: 0, selfBlame: 0, probesAsked: 0, callbackUsed: false, lastProbe: "", grudge: structuredClone(grudge),
});

export interface Plan {
	turn: number;
	rule: string;
	why: string;
	act: Act;
	person: string;
	theme: Theme | "any";
	tone: string; // derived from the dials, handed to the model slots
	script?: string; // safety-critical fixed reply (crisis, check-in): the model is not used at all
	fallback?: string; // the reply to use only if the model is down or keeps breaking the rules
	facts?: string; // true things the reply may mention (e.g. the session recap)
	hour?: number;
	reflect?: { quote: string; emotion: Emotion | "none"; maxWords: number };
	fixed1?: string; // fixed line after the reflection (validation / join / celebration)
	story?: { id: string; text: string; bridge: string; lesson: string };
	point?: { kind: "otherSide" | "challenge" | "break"; maxWords: number };
	breakLine?: string;
	observe?: string;
	callback?: string;
	extra: string[]; // fixed closing lines for the written fallback (next step)
	playful?: boolean; // a light joke is welcome this turn
	encourage?: boolean; // end with a short word of belief in them, if it fits
	probe?: string; // a direction for the one question, if one is asked
	probeId?: string;
	ask: "required" | "optional" | "none"; // may the reply end in a question? (render lowers it if Ted has been asking too much)
	needsMore?: boolean; // HELP: nothing to work with yet
	stuck?: number; // STUCK: how many times in a row they said they do not know
	features: Features;
}

export interface Ctx {
	dials: Dials;
	hour: number; // 0-23, local, of the user's message
	now: number; // ms, of the user's message (grudge decay)
	past: { title: string; themes: string[]; takeaways: string[] }[];
}

const LABEL: Record<string, string> = {
	anger: "anger", unseen: "feeling unseen", sadness: "sadness", loneliness: "loneliness", fear: "worry", shame: "being hard on yourself", guilt: "guilt", exhaustion: "exhaustion", confusion: "feeling stuck", joy: "joy",
	work: "work", family: "family", partner: "your relationship", friends: "friends", money: "money", health: "your health", selfworth: "how you see yourself", future: "the future", creative: "your creative work",
};
export const label = (k: string) => LABEL[k] ?? k;

/** Themes that win a tie, most concrete first ("selfworth" is an undercurrent, so it loses ties). */
const PRIORITY = ["work", "family", "partner", "friends", "money", "health", "future", "creative", "selfworth"];
const rank = (k: string) => (PRIORITY.includes(k) ? PRIORITY.indexOf(k) : 99);
const top = (rec: Record<string, number>): string => Object.entries(rec).sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
const bump = (rec: Record<string, number>, keys: string[]) => keys.forEach((k) => (rec[k] = (rec[k] ?? 0) + 1));
const level = (v: number, lo: string, mid: string, hi: string) => (v < 35 ? lo : v > 65 ? hi : mid);

function toneOf(d: Dials): string {
	return [level(d.candor, "gentle", "honest but kind", "frank"), level(d.joy, "calm", "warm", "bright"), level(d.empathy, "practical", "caring", "very caring")].join(", ");
}

function bucket(h: number): keyof typeof GREETINGS {
	return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
}

function chooseProbe(mem: Memory, f: Features, seed: number): Probe | undefined {
	const want = new Set<string>([...f.emotions, ...f.themes]);
	const layer = Math.min(1 + mem.probesAsked, mem.turn >= 6 ? 4 : mem.turn >= 3 ? 3 : 2); // the deep questions wait until there is a conversation
	const fresh = PROBES.filter((p) => !mem.usedProbes.includes(p.id));
	const score = (p: Probe) => (p.tags.some((t) => want.has(t)) ? 2 : p.tags.includes("any") ? 1 : 0);
	for (const l of [layer, layer - 1, layer + 1, layer - 2, layer + 2, 1, 2, 3, 4]) {
		const here = fresh.filter((p) => p.layer === l && score(p) > 0);
		if (!here.length) continue;
		const best = Math.max(...here.map(score));
		return pick(here.filter((p) => score(p) === best), seed);
	}
	return undefined;
}

function chooseStory(mem: Memory, f: Features, d: Dials, act: Act): Story | undefined {
	const gap = d.anecdote >= 70 ? 2 : d.anecdote >= 40 ? 3 : 5;
	if (mem.turn - mem.lastStoryTurn < gap) return undefined;
	const want = new Set<string>([...f.themes, ...f.emotions]);
	// The story that fits best wins; a decision prefers the stories about choosing.
	const score = (s: Story) => s.themes.filter((t) => want.has(t)).length + (act === "DECISION" && s.themes.some((t) => t === "confusion" || t === "future") ? 2 : 0);
	return STORIES.filter((s) => !mem.usedStories.includes(s.id) && score(s) > 0).sort((a, b) => score(b) - score(a))[0];
}

export function summarize(mem: Memory): { topic: string; takeaways: string[] } {
	const theme = top(mem.themes);
	const emotion = top(mem.emotions);
	const person = top(mem.persons);
	const topic = [theme ? label(theme) : emotion ? label(emotion) : "a chat", person].filter(Boolean).join(" · ");
	const takeaways = [
		`Main theme: ${theme || "general"}${person ? ` (${person})` : ""}`,
		emotion ? `What came up: ${Object.keys(mem.emotions).sort((a, b) => mem.emotions[b] - mem.emotions[a]).slice(0, 3).join(", ")}` : "",
		mem.selfBlame > 0 ? "You named your own part in it, which takes honesty." : person ? "Worth a look: what part of it is yours, and what isn't." : "",
		mem.lastProbe ? `Open question: ${mem.lastProbe}` : "",
	].filter(Boolean);
	return { topic: topic.charAt(0).toUpperCase() + topic.slice(1), takeaways };
}

/** What the engine knows about the whole conversation, in plain words, for the session note. */
const third = (l: string) => l.replace(/\byourself\b/g, "themselves").replace(/\byour\b/g, "their").replace(/\byou\b/g, "they");

export function facts(mem: Memory): { themes: string[]; emotions: string[]; person: string; ownedPart: boolean; openQuestion: string } {
	const ranked = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0])).map(([k]) => k);
	return {
		themes: ranked(mem.themes).slice(0, 3).map((k) => third(label(k))),
		emotions: ranked(mem.emotions).slice(0, 3).map((k) => third(label(k))),
		person: top(mem.persons),
		ownedPart: mem.selfBlame > 0,
		openQuestion: mem.lastProbe,
	};
}

/** One turn. Pure: the same (memory, features, context) always give the same plan. */
export function step(prev: Memory, f: Features, ctx: Ctx): { plan: Plan; mem: Memory } {
	const mem: Memory = structuredClone(prev);
	const d = ctx.dials;
	mem.turn += 1;
	const seed = mem.turn * 7919 + f.words * 31 + (f.text.charCodeAt(0) || 0);
	const aimedAtSomeone = f.persons.length > 0 || f.pronoun;
	// Complaining about someone counts as a hard feeling even without a feeling word ("she always nags me for no reason").
	const negative = f.emotions.some((e) => e !== "joy") || f.hate > 0 || (aimedAtSomeone && (f.blameOther > 0 || f.absolutes > 0));
	const contentful = negative || f.emotions.length > 0 || f.themes.length > 0 || f.persons.length > 0 || f.goodNews || f.decision;
	const isVent = negative && (f.persons.length > 0 || f.pronoun || f.hate > 0 || f.blameOther > 0);
	const person = f.persons[0] ?? (f.pronoun ? mem.lastPerson : "") ?? "";
	const base = { turn: mem.turn, person, theme: (f.themes[0] ?? "any") as Theme | "any", tone: toneOf(d), extra: [] as string[], features: f };
	// Whether a question may close the reply: first things get one, follow-ups only if it helps, some moves never.
	const firstQuestion = mem.probesAsked === 0; // read before any rule below asks one
	const askFor = (act: Act): Plan["ask"] =>
		act === "CLOSE" ? "none" : act === "READ" ? "required" : act === "LISTEN" || act === "EXPLORE" ? (firstQuestion ? "required" : "optional") : "optional";
	const mk = (rule: string, act: Act, why: string, rest: Partial<Plan> = {}): Plan => ({ ask: askFor(act), ...base, rule, act, why, ...rest });

	// Memory update (everything the rules below may count on).
	bump(mem.themes, f.themes);
	bump(mem.emotions, f.emotions);
	bump(mem.persons, f.persons);
	mem.selfBlame += f.blameSelf;
	mem.stuck = f.dontKnow ? mem.stuck + 1 : 0;
	let breakNow = false;
	if (isVent) {
		const who = resolvePerson(person, mem.lastPerson);
		mem.lastPerson = who;
		mem.ventBy[who] = (mem.ventBy[who] ?? 0) + 1;
		breakNow = ventAbout(mem.grudge, who, f.hate, ctx.now);
		base.person = who;
	} else if (f.persons[0]) mem.lastPerson = f.persons[0];
	const who = base.person;

	// ---- Rules: first match wins -------------------------------------------------------------------------------
	if (f.crisis === 2) return { plan: mk("R01-crisis", "CRISIS", "explicit self-harm language", { script: CRISIS_SCRIPT }), mem };
	if (f.crisis === 1) return { plan: mk("R02-checkin", "CHECKIN", "hopeless language, ask directly", { script: CHECKIN_SCRIPT }), mem };
	if (f.farewell) {
		const s = summarize(mem);
		const recap = mem.turn > 1 ? `Today we spent time on ${s.topic.toLowerCase()}. ` : "";
		return { plan: mk("R03-close", "CLOSE", "farewell", { fallback: `${recap}${pick(CLOSERS, seed)}`, facts: recap.trim() }), mem };
	}
	if (f.links.length && f.wordsNoLinks <= 10) return { plan: mk("R03b-read", "READ", "they shared a page from their journal", { probe: ((mem.probesAsked += 1), (mem.lastProbe = pick(["What made you want to look at this one together?", "Is there a part of it you would like to talk about?"], seed))) }), mem };
	if (f.greeting && !contentful) return { plan: mk("R04-greet", "GREET", "greeting only", { fallback: pick(GREETINGS[bucket(ctx.hour)], seed), hour: ctx.hour }), mem };
	if (f.thanks && !contentful) return { plan: mk("R05-thanks", "ACK", "thanks only", { fallback: pick(THANKS_REPLIES, seed) }), mem };
	if (f.dontKnow && mem.turn > 1) return { plan: mk("R05b-stuck", "STUCK", `they said they do not know (${mem.stuck} in a row): stop asking, offer a way forward`, { stuck: mem.stuck }), mem };
	if (f.words <= 3 && !contentful && !f.question) return { plan: mk("R08-short", "CHAT", "a very short message with nothing to probe: answer it like a friend", { fallback: pick(SHORT_REPLIES, seed), playful: d.silliness >= 65 && mem.turn % 2 === 0 }), mem };

	// Shared pieces for the acts below.
	const emotion: Emotion | "none" = f.emotions[0] ?? "none";
	const reflect = { quote: f.quote, emotion, maxWords: d.empathy >= 70 ? 30 : 22 };
	const probe = (pool?: string[]): { probe?: string; probeId?: string } => {
		if (pool) {
			const t = pick(pool, seed);
			mem.lastProbe = t;
			mem.probesAsked += 1;
			return { probe: t };
		}
		const p = chooseProbe(mem, f, seed);
		if (!p) return {};
		mem.usedProbes.push(p.id);
		mem.probesAsked += 1;
		mem.lastProbe = p.text;
		return { probe: p.text, probeId: p.id };
	};
	const modifiers = (plan: Plan): Plan => {
		const story = (["BALANCE", "CHALLENGE", "DECISION"] as Act[]).includes(plan.act) ? chooseStory(mem, f, d, plan.act) : undefined;
		if (story) {
			mem.usedStories.push(story.id);
			mem.lastStoryTurn = mem.turn;
			plan.story = { id: story.id, text: story.text, lesson: story.lesson, bridge: pick(BRIDGES, seed) };
		}
		const patternKey = [...Object.entries(mem.themes), ...Object.entries(mem.emotions)].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1])[0]?.[0];
		if (patternKey && mem.turn - mem.lastObserveTurn >= 4 && !(["BREAK", "CELEBRATE"] as Act[]).includes(plan.act)) {
			mem.lastObserveTurn = mem.turn;
			plan.observe = pick(OBSERVE, seed).replace("{what}", label(patternKey));
		}
		const past = ctx.past.find((p) => p.themes.some((t) => f.themes.includes(t as Theme)));
		if (past && !mem.callbackUsed && mem.turn >= 2 && !(["BREAK", "CELEBRATE", "GREET"] as Act[]).includes(plan.act)) {
			mem.callbackUsed = true;
			plan.callback = CALLBACK.replace("{past}", past.takeaways[0]?.replace(/^Main theme: /, "").toLowerCase() || past.title);
		}
		const sensitive = f.emotions.some((e) => ["sadness", "fear", "shame", "guilt", "loneliness"].includes(e));
		// A joke only when the mood is light and nobody is hurting; belief only when someone is doubting themselves, and not every turn.
		if (d.silliness >= 65 && (["LISTEN", "EXPLORE", "CELEBRATE", "CHAT"] as Act[]).includes(plan.act) && f.hate === 0 && !sensitive && mem.turn % 2 === 0) plan.playful = true;
		const doubting = f.emotions.some((e) => ["shame", "fear", "exhaustion"].includes(e)) || f.themes.includes("selfworth");
		if (d.belief >= 70 && doubting && mem.turn - mem.lastEncourageTurn >= 4 && !(["CRISIS", "CHECKIN", "GREET", "CHAT", "CLOSE"] as Act[]).includes(plan.act)) {
			plan.encourage = true;
			mem.lastEncourageTurn = mem.turn;
		}
		return plan;
	};

	if (breakNow) {
		const emo = f.emotions.find((e) => e !== "joy") ?? "anger";
		return { plan: modifiers(mk("R06-break", "BREAK", `grudge score for ${who} crossed the limit`, { reflect, fixed1: pick(VALIDATE[emo], seed), breakLine: BREAK_LINE, point: { kind: "break", maxWords: 40 }, ...probe(OWN_SHARE_PROBES), extra: [pick(NEXT_STEPS, seed)] })), mem };
	}
	if (f.goodNews) return { plan: modifiers(mk("R07-celebrate", "CELEBRATE", "good news", { fixed1: pick(CELEBRATE_LINES, seed), ...probe(CELEBRATE_PROBES) })), mem };
	if (f.needsLift) return { plan: modifiers(mk("R07b-lift", "HYPE", "they want a lift: give a genuine, specific one")), mem };
	const detail = f.items >= 2 || (f.words >= 14 && contentful);
	if (f.asksHelp || (mem.helpOpen && detail && !isVent)) {
		mem.helpOpen = !detail;
		return { plan: modifiers(mk("R09b-help", "HELP", detail ? "they want help and gave me something to work with: take a position" : "they want help but have not said what with yet", { needsMore: !detail, ask: detail ? "optional" : "required" })), mem };
	}
	if (f.decision) return { plan: modifiers(mk("R09-decision", "DECISION", "a decision is being weighed", { reflect, ...probe(DECISION_PROBES) })), mem };

	if (isVent) {
		const vents = mem.ventBy[who] ?? 1;
		const balanceAt = d.candor >= 70 ? 1 : d.candor >= 40 ? 2 : 3;
		const oneSided = f.absolutes > 0 && f.blameSelf === 0 && mem.selfBlame === 0;
		if (f.blameSelf > 0) {
			const emo = f.emotions.find((e) => e === "guilt" || e === "shame") ?? "guilt";
			return { plan: modifiers(mk("R10d-owns-part", "LISTEN", "the user owns part of it: support, do not pile on", { reflect, fixed1: pick(VALIDATE[emo], seed), ...probe() })), mem };
		}
		if (vents >= balanceAt && oneSided && d.challenge >= 40) {
			return { plan: modifiers(mk("R10c-challenge", "CHALLENGE", "one-sided with absolutes", { reflect, point: { kind: "challenge", maxWords: 40 }, ...probe(OWN_SHARE_PROBES) })), mem };
		}
		if (vents >= balanceAt) {
			return { plan: modifiers(mk("R10b-balance", "BALANCE", `vent #${vents} about ${who}: time for the other side`, { reflect, point: { kind: "otherSide", maxWords: 40 }, ...probe(OWN_SHARE_PROBES) })), mem };
		}
		const emo = f.emotions.find((e) => e !== "joy") ?? "anger";
		const join = d.silliness >= 60 && f.hate <= 1 ? pick(JOIN, seed) : pick(VALIDATE[emo], seed);
		return { plan: modifiers(mk("R10a-listen", "LISTEN", `vent #${vents} about ${who}: listen first`, { reflect, fixed1: join, ...probe() })), mem };
	}
	if (negative) {
		const emo = f.emotions.find((e) => e !== "joy") ?? "sadness";
		return { plan: modifiers(mk("R11-feeling", "LISTEN", "a feeling to be heard", { reflect, fixed1: pick(VALIDATE[emo], seed), ...probe() })), mem };
	}
	if (contentful && f.words >= 4) return { plan: modifiers(mk("R12-explore", "EXPLORE", "something to explore", { reflect, ...probe() })), mem };
	return { plan: mk("R13-default", "CHAT", "nothing to probe", { fallback: pick(SHORT_REPLIES, seed), playful: d.silliness >= 65 && mem.turn % 2 === 0 }), mem };
}

/** Replay a whole conversation: the memory and the plan for the latest user message. Deterministic. */
export function replay(turns: { text: string; at: number }[], perceive: (t: string) => Features, make: (at: number) => Omit<Ctx, "now">, seedGrudge: Grudges = {}): { mem: Memory; plan: Plan | undefined } {
	let mem = emptyMemory(seedGrudge);
	let plan: Plan | undefined;
	for (const t of turns) {
		const c = make(t.at);
		({ plan, mem } = step(mem, perceive(t.text), { ...c, now: t.at }));
	}
	return { mem, plan };
}
