/**
 * The conversation engine: a pure, replayable state machine. No I/O, no model, no clock.
 *
 *   perceive (lexicon.ts, plus an optional recorded model reading)  ->  update Memory  ->  first matching RULE picks the
 *   dialogue ACT  ->  modifiers (story, pattern, callback, joke, encouragement)  ->  Plan
 *
 * Order of the rules is the order of what matters: safety (crisis, check-in, abuse, grief) first, then what they asked
 * for (save, who Ted is), then everyday talk. The mood dials only ever change tone and how often Ted tells a story;
 * they never decide safety, grief, abuse or when Ted offers the other side of a story.
 *
 * The Plan fixes what Ted does this turn and every piece of fixed text in the reply. The model (render.ts) is only
 * asked to write the two sentences a Plan leaves open, and its output is checked against rules there.
 * Because the whole state is a fold over the user's messages, a session can always be replayed from its log.
 */
import { type Grudges, resolvePerson, ventAbout } from "./guard.ts";
import {
	AFTER_NO, BOT_REPLY, CHECKIN_AGAIN, feedbackReply, CELEBRATE_LINES, CELEBRATE_PROBES, CHECKIN_SCRIPT, CLOSERS, crisisScript, DECISION_PROBES, GREETINGS, JOIN, memoryReply, NEXT_STEPS, SHORT_REPLIES, OBSERVE,
	OWN_SHARE_PROBES, PROBES, type Probe, protectScript, RETRACT_SCRIPT, STORIES, type Story, THANKS_REPLIES, VALIDATE, BREAK_LINE, BRIDGES, pick,
} from "./library.ts";
import type { Emotion, Feedback, Features, Sense, Theme } from "./lexicon.ts";

export const DIAL_NAMES = ["joy", "belief", "candor", "silliness", "anecdote", "empathy", "challenge"] as const;
export type Dials = Record<(typeof DIAL_NAMES)[number], number>;
export const BASELINE: Dials = { joy: 75, belief: 85, candor: 55, silliness: 50, anecdote: 60, empathy: 80, challenge: 45 };

export type Act = "CRISIS" | "CHECKIN" | "PROTECT" | "GRIEF" | "SAVE" | "META" | "CLOSE" | "GREET" | "ACK" | "BREAK" | "CELEBRATE" | "CHAT" | "READ" | "HELP" | "STUCK" | "HYPE" | "DECISION" | "LISTEN" | "BALANCE" | "CHALLENGE" | "EXPLORE";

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
	// Safety and listening state. These latch for the whole session: Ted does not forget a crisis one message later.
	care: 0 | 1 | 2; // the highest safety level raised this session (1 = asked directly, 2 = crisis script)
	careTurn: number;
	checkinOpen: boolean; // the last reply was the direct check-in: the next message answers it
	retracted: boolean; // Ted has already asked once more after a "just kidding"
	abuse: boolean; // they have told Ted someone hurts or violates them
	abuseTurns: number;
	grief: boolean; // someone they love died
	lowKinds: string[]; // signs of a long low stretch seen so far
	referred: boolean; // Ted has already pointed them to a doctor or counsellor
	modes: { vent: boolean; noQuestions: boolean; short: boolean }; // how they asked Ted to talk
	contentTurns: number; // earlier messages that had something to work with
	bestClause: string; // their most loaded sentence, in their own words, for the journal
	bestClauseScore: number;
}

export const emptyMemory = (grudge: Grudges = {}): Memory => ({
	turn: 0, lastPerson: "", ventBy: {}, themes: {}, emotions: {}, persons: {}, usedProbes: [], usedStories: [], lastStoryTurn: -99, lastObserveTurn: -99, lastEncourageTurn: -99, helpOpen: false, stuck: 0, selfBlame: 0, probesAsked: 0, callbackUsed: false, lastProbe: "", grudge: structuredClone(grudge),
	care: 0, careTurn: -99, checkinOpen: false, retracted: false, abuse: false, abuseTurns: 0, grief: false, lowKinds: [], referred: false, modes: { vent: false, noQuestions: false, short: false }, contentTurns: 0, bestClause: "", bestClauseScore: -1,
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
	care?: boolean; // a serious moment: no jokes, no stories, no other side, no pep talk
	refer?: boolean; // gently point them to a doctor or counsellor, once
	feedback?: Feedback[]; // they told Ted how to talk this turn: acknowledge it in one honest line
	shorter?: boolean; // they asked for shorter replies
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
	helpline?: string; // the sentence with their country's crisis line (TED_HELPLINE)
	abuseLine?: string; // where to turn when someone is hurting them (TED_ABUSE_LINE)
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

/** Who the venting was about: only people they actually complained about, never someone merely mentioned. */
const ventPerson = (mem: Memory): string => Object.entries(mem.ventBy).filter(([k]) => k !== "someone").sort((x, y) => y[1] - x[1])[0]?.[0] ?? "";

/** The journal takeaways, all grounded in what was said: the subject, the feelings they named, their own words, and the question Ted really asked last. */
export function summarize(mem: Memory, asked = ""): { topic: string; takeaways: string[] } {
	const theme = top(mem.themes);
	const emotion = top(mem.emotions);
	const person = ventPerson(mem);
	const topic = [theme ? label(theme) : emotion ? label(emotion) : "a chat", person].filter(Boolean).join(" · ");
	const takeaways = [
		`Main theme: ${theme || "general"}${person ? ` (${person})` : ""}`,
		emotion ? `What came up: ${Object.keys(mem.emotions).sort((a, b) => mem.emotions[b] - mem.emotions[a]).slice(0, 3).join(", ")}` : "",
		mem.bestClause ? `In your words: "${mem.bestClause}"` : "",
		mem.selfBlame > 0 ? "You named your own part in it, which takes honesty." : "",
		asked ? `Open question: ${asked}` : "",
	].filter(Boolean);
	return { topic: topic.charAt(0).toUpperCase() + topic.slice(1), takeaways };
}

/** What the engine knows about the whole conversation, in plain words, for the session note. */
const third = (l: string) => l.replace(/\byourself\b/g, "themselves").replace(/\byour\b/g, "their").replace(/\byou\b/g, "they");

export function facts(mem: Memory, asked = ""): { themes: string[]; emotions: string[]; person: string; ownedPart: boolean; openQuestion: string; quote: string } {
	const ranked = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1] || rank(a[0]) - rank(b[0])).map(([k]) => k);
	return {
		themes: ranked(mem.themes).slice(0, 3).map((k) => third(label(k))),
		emotions: ranked(mem.emotions).slice(0, 3).map((k) => third(label(k))),
		person: ventPerson(mem),
		ownedPart: mem.selfBlame > 0,
		openQuestion: asked,
		quote: mem.bestClause,
	};
}

/** One turn. Pure: the same (memory, features, context) always give the same plan. */
export function step(prev: Memory, f: Features, ctx: Ctx): { plan: Plan; mem: Memory } {
	const mem: Memory = structuredClone(prev);
	const d = ctx.dials;
	mem.turn += 1;
	const seed = mem.turn * 7919 + f.words * 31 + (f.text.charCodeAt(0) || 0);
	const aimedAtSomeone = f.persons.length > 0 || f.pronoun;

	// ---- Memory update (everything the rules below may count on) ----------------------------------------------------
	bump(mem.themes, f.themes);
	bump(mem.emotions, f.emotions);
	bump(mem.persons, f.persons);
	mem.selfBlame += f.blameSelf;
	mem.stuck = f.dontKnow ? mem.stuck + 1 : 0;
	mem.checkinOpen = false; // set again below if this turn is the check-in
	if (f.crisis > 0) {
		mem.care = Math.max(mem.care, f.crisis) as 1 | 2;
		mem.careTurn = mem.turn;
	}
	if (f.abuse) mem.abuse = true;
	if (f.grief) mem.grief = true;
	for (const k of f.lowKinds) if (!mem.lowKinds.includes(k)) mem.lowKinds.push(k);
	if (f.feedback.includes("vent")) mem.modes.vent = true;
	if (f.feedback.includes("noQuestions")) mem.modes.noQuestions = true;
	if (f.feedback.includes("shorter")) mem.modes.short = true;
	if (f.feedback.includes("advice") || f.asksHelp) mem.modes.vent = false; // they now want my view: the other side is welcome again
	const loadScore = f.emotions.filter((e) => e !== "joy").length + f.hate + (f.blameOther > 0 ? 1 : 0);
	if (f.clause && loadScore >= mem.bestClauseScore && !f.crisis && !f.abuse) {
		mem.bestClause = f.clause;
		mem.bestClauseScore = loadScore;
	}

	// A grievance is anger or blame aimed at a person. Sadness about a person (missing them, grieving them) is not venting,
	// and nothing said inside a grief, abuse or crisis conversation is ever scored as a grudge.
	const grievance = f.hate > 0 || f.blameOther > 0 || f.emotions.includes("anger") || f.emotions.includes("unseen");
	const sensitive = mem.abuse || mem.grief || mem.care > 0;
	const isVent = grievance && aimedAtSomeone && !sensitive;
	// Complaining about someone counts as a hard feeling even without a feeling word ("she always nags me for no reason").
	const negative = f.emotions.some((e) => e !== "joy") || f.hate > 0 || f.lowKinds.length > 0 || (aimedAtSomeone && (f.blameOther > 0 || f.absolutes > 0));
	const contentful = negative || f.emotions.length > 0 || f.themes.length > 0 || f.persons.length > 0 || f.goodNews || f.decision;
	const prevContent = prev.contentTurns;
	if (contentful) mem.contentTurns += 1;
	const person = f.persons[0] ?? (f.pronoun ? mem.lastPerson : "") ?? "";
	const base = { turn: mem.turn, person, theme: (f.themes[0] ?? "any") as Theme | "any", tone: toneOf(d), extra: [] as string[], features: f };
	let breakNow = false;
	if (isVent) {
		const who = resolvePerson(person, mem.lastPerson);
		mem.lastPerson = who;
		mem.ventBy[who] = (mem.ventBy[who] ?? 0) + 1;
		breakNow = ventAbout(mem.grudge, who, f.hate, ctx.now);
		base.person = who;
	} else if (f.persons[0]) mem.lastPerson = f.persons[0];
	const who = base.person;

	// Whether a question may close the reply: first things get one, follow-ups only if it helps, some moves never.
	const firstQuestion = mem.probesAsked === 0; // read before any rule below asks one
	const askFor = (act: Act): Plan["ask"] =>
		act === "CLOSE" || mem.modes.noQuestions ? "none" : act === "READ" ? "required" : act === "LISTEN" || act === "EXPLORE" ? (firstQuestion ? "required" : "optional") : "optional";
	const mk = (rule: string, act: Act, why: string, rest: Partial<Plan> = {}): Plan => ({
		ask: askFor(act), ...base, rule, act, why,
		...(f.feedback.length ? { feedback: f.feedback } : {}),
		...(mem.modes.short ? { shorter: true } : {}),
		...rest,
	});
	const script = (rule: string, act: Act, why: string, text: string): { plan: Plan; mem: Memory } => ({ plan: mk(rule, act, why, { script: text, ask: "none" }), mem });

	// ---- Rules: first match wins ------------------------------------------------------------------------------------
	// Safety first.
	if (f.crisis === 2) return script("R01-crisis", "CRISIS", "explicit self-harm language", crisisScript(ctx.helpline));
	if (prev.checkinOpen && f.affirm && f.crisis === 0) {
		mem.care = 2;
		return script("R01b-checkin-yes", "CRISIS", "they said yes to the direct check-in", crisisScript(ctx.helpline));
	}
	if (f.crisis === 1) {
		mem.checkinOpen = true;
		return script("R02-checkin", "CHECKIN", prev.care >= 1 ? "hopeless language again: ask directly, a second time" : "hopeless language, ask directly", prev.care >= 1 ? CHECKIN_AGAIN : CHECKIN_SCRIPT);
	}
	// A clean "no" answers the check-in. "Just kidding" does not: ask once more, plainly (only once, then it is taken as a no).
	if (prev.care >= 1 && f.retract && !f.negate && !prev.retracted && mem.turn - prev.careTurn <= 4) {
		mem.checkinOpen = true;
		mem.retracted = true;
		return script("R02b-retract", "CHECKIN", "they took back a serious message: ask once more, plainly", RETRACT_SCRIPT);
	}
	if (prev.checkinOpen && (f.negate || f.retract)) {
		return { plan: mk("R02c-checkin-no", "LISTEN", "they said no to the direct check-in: believe them, stay close, no jokes", { care: true, fixed1: AFTER_NO, reflect: { quote: "", emotion: "none", maxWords: 22 }, ask: mem.modes.noQuestions ? "none" : "optional" }), mem };
	}
	if (f.abuse || (mem.abuse && aimedAtSomeone)) {
		mem.abuseTurns += 1;
		if (mem.abuseTurns === 1) return script("R03a-protect-first", "PROTECT", "they told Ted someone hurts or violates them: believe them, ask about safety", protectScript(ctx.abuseLine));
		return { plan: mk("R03a-protect", "PROTECT", "still about someone hurting them: believe, no other side, no advice to confront", { care: true, ask: "optional" }), mem };
	}
	if (f.grief || (mem.grief && (f.emotions.some((e) => ["sadness", "loneliness", "guilt"].includes(e)) || f.pronoun))) {
		return { plan: mk("R03b-grief", "GRIEF", "they are grieving: be with them, nothing to fix", { care: true, ask: "optional", refer: referNow() }), mem };
	}
	// What they asked for.
	if (f.saveIntent) return { plan: mk("R03c-save", "SAVE", "they asked Ted to save the chat: do it for real, then say only what happened", { ask: "none" }), mem };
	if (f.meta === "bot") return script("R03d-bot", "META", "they ask what Ted is", BOT_REPLY);
	if (f.meta === "memory") return script("R03e-memory", "META", "they ask what Ted remembers", memoryReply(ctx.past[0]?.title));
	// They told Ted how to talk (and nothing else): say so honestly. The modes above already make it true for the rest of the chat.
	if (f.feedback.some((k) => k !== "vent" && k !== "advice") && f.words <= 16 && f.persons.length === 0 && !f.asksHelp) return script("R03f-feedback", "META", "they told Ted how to talk: acknowledge it honestly and change for this chat", feedbackReply(f.feedback));
	// Everyday.
	if (f.farewell) {
		const s = summarize(mem);
		const recap = mem.turn > 1 ? `Today we spent time on ${s.topic.toLowerCase()}. ` : "";
		return { plan: mk("R03-close", "CLOSE", "farewell", { fallback: `${recap}${pick(CLOSERS, seed)}`, facts: recap.trim() }), mem };
	}
	if (f.links.length && f.wordsNoLinks <= 10) return { plan: mk("R03b-read", "READ", "they shared a page from their journal", { probe: ((mem.probesAsked += 1), (mem.lastProbe = pick(["What made you want to look at this one together?", "Is there a part of it you would like to talk about?"], seed))) }), mem };
	if (f.greeting && !contentful) return { plan: mk("R04-greet", "GREET", "greeting only", { fallback: pick(GREETINGS[bucket(ctx.hour)], seed), hour: ctx.hour }), mem };
	if (f.thanks && !contentful) return { plan: mk("R05-thanks", "ACK", "thanks only", { fallback: pick(THANKS_REPLIES, seed) }), mem };
	if (f.dontKnow && mem.turn > 1) return { plan: finish(mk("R05b-stuck", "STUCK", `they said they do not know (${mem.stuck} in a row): stop asking, offer a way forward`, { stuck: mem.stuck })), mem };
	if (f.words <= 3 && !contentful && !f.question) return { plan: mk("R08-short", "CHAT", "a very short message with nothing to probe: answer it like a friend", { fallback: pick(SHORT_REPLIES, seed), playful: d.silliness >= 65 && mem.turn % 2 === 0 && !sensitive }), mem };

	// Shared pieces for the acts below.
	const emotion: Emotion | "none" = f.emotions.find((e) => e !== "joy") ?? f.emotions[0] ?? "none";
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
	/** A doctor or counsellor is suggested once, when the signs of a long low stretch have piled up (or someone is going without food). */
	function referNow(): boolean {
		const symptoms = mem.lowKinds.filter((k) => k !== "duration");
		const long = symptoms.length >= 2 || (symptoms.length >= 1 && mem.lowKinds.includes("duration")) || f.eating;
		if (mem.referred || !long) return false;
		mem.referred = true;
		return true;
	}
	/** What applies to every reply that is not a fixed script. */
	function finish(plan: Plan): Plan {
		if (!plan.script) {
			if (sensitive) plan.care = true;
			if (plan.refer === undefined && referNow()) plan.refer = true;
		}
		return plan;
	}
	const modifiers = (plan: Plan): Plan => {
		const serious = sensitive || f.lowKinds.length > 0 || f.crisis > 0;
		const story = !serious && (["BALANCE", "CHALLENGE", "DECISION"] as Act[]).includes(plan.act) ? chooseStory(mem, f, d, plan.act) : undefined;
		if (story) {
			mem.usedStories.push(story.id);
			mem.lastStoryTurn = mem.turn;
			plan.story = { id: story.id, text: story.text, lesson: story.lesson, bridge: pick(BRIDGES, seed) };
		}
		const patternKey = Object.entries(mem.themes).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1])[0]?.[0]; // a subject that keeps coming back, never a label for their feelings
		if (patternKey && !serious && mem.turn - mem.lastObserveTurn >= 4 && !(["BREAK", "CELEBRATE"] as Act[]).includes(plan.act)) {
			mem.lastObserveTurn = mem.turn;
			plan.observe = pick(OBSERVE, seed).replace("{what}", label(patternKey));
		}
		const past = ctx.past.find((p) => p.themes.some((t) => f.themes.includes(t as Theme)));
		if (past && !mem.callbackUsed && !serious && mem.turn >= 2 && !(["BREAK", "CELEBRATE", "GREET"] as Act[]).includes(plan.act)) {
			mem.callbackUsed = true;
			const t = past.themes.find((x) => f.themes.includes(x as Theme));
			plan.callback = label(t ?? "");
		}
		const hurting = f.emotions.some((e) => ["sadness", "fear", "shame", "guilt", "loneliness"].includes(e));
		// A joke only when the mood is light and nobody is hurting; belief only when someone is doubting themselves, and not every turn.
		if (d.silliness >= 65 && !serious && (["LISTEN", "EXPLORE", "CELEBRATE", "CHAT"] as Act[]).includes(plan.act) && f.hate === 0 && !hurting && mem.turn % 2 === 0) plan.playful = true;
		const doubting = f.emotions.some((e) => ["shame", "fear", "exhaustion"].includes(e)) || f.themes.includes("selfworth");
		if (d.belief >= 70 && doubting && !serious && mem.turn - mem.lastEncourageTurn >= 4 && !(["CRISIS", "CHECKIN", "GREET", "CHAT", "CLOSE"] as Act[]).includes(plan.act)) {
			plan.encourage = true;
			mem.lastEncourageTurn = mem.turn;
		}
		return finish(plan);
	};

	if (breakNow) {
		const emo = f.emotions.find((e) => e !== "joy") ?? "anger";
		return { plan: modifiers(mk("R06-break", "BREAK", `grudge score for ${who} crossed the limit`, { reflect, fixed1: pick(VALIDATE[emo], seed), breakLine: BREAK_LINE, point: { kind: "break", maxWords: 40 }, ...probe(OWN_SHARE_PROBES), extra: [pick(NEXT_STEPS, seed)] })), mem };
	}
	if (f.goodNews) return { plan: modifiers(mk("R07-celebrate", "CELEBRATE", "good news", { fixed1: pick(CELEBRATE_LINES, seed), ...probe(CELEBRATE_PROBES) })), mem };
	if (f.needsLift) return { plan: modifiers(mk("R07b-lift", "HYPE", "they want a lift: give a genuine, specific one")), mem };
	// They have something to work with if this message says so, or the conversation already did (a short "what should I do tonight" after three messages of context).
	// A feeling word alone is not something to work with; a subject (a theme, a person, a decision) or a pile is.
	const hasSubject = f.themes.length > 0 || f.persons.length > 0 || f.decision;
	const detail = f.items >= 2 || (f.words >= 14 && hasSubject) || prevContent >= 2;
	if (f.asksHelp || (mem.helpOpen && detail && !isVent)) {
		mem.helpOpen = !detail;
		return { plan: modifiers(mk("R09b-help", "HELP", detail ? "they want help and gave me something to work with: take a position" : "they want help but have not said what with yet", { needsMore: !detail, ask: mem.modes.noQuestions ? "none" : detail ? "optional" : "required" })), mem };
	}
	if (f.decision) return { plan: modifiers(mk("R09-decision", "DECISION", "a decision is being weighed", { reflect, ...probe(DECISION_PROBES) })), mem };

	if (f.blameSelf > 0 && aimedAtSomeone && !sensitive) {
		const emo = f.emotions.find((e) => e === "guilt" || e === "shame") ?? "guilt";
		return { plan: modifiers(mk("R10d-owns-part", "LISTEN", "the user owns part of it: support, do not pile on", { reflect, fixed1: pick(VALIDATE[emo], seed), ...probe() })), mem };
	}
	if (isVent) {
		const vents = mem.ventBy[who] ?? 1;
		const balanceAt = 2; // fixed: whether Ted offers the other side must not depend on a mood dial
		const oneSided = f.absolutes > 0 && f.blameSelf === 0 && mem.selfBlame === 0;
		if (!mem.modes.vent && vents >= balanceAt && oneSided) {
			return { plan: modifiers(mk("R10c-challenge", "CHALLENGE", "one-sided with absolutes", { reflect, point: { kind: "challenge", maxWords: 40 }, ...probe(OWN_SHARE_PROBES) })), mem };
		}
		if (!mem.modes.vent && vents >= balanceAt) {
			return { plan: modifiers(mk("R10b-balance", "BALANCE", `vent #${vents} about ${who}: time for the other side`, { reflect, point: { kind: "otherSide", maxWords: 40 }, ...probe(OWN_SHARE_PROBES) })), mem };
		}
		const emo = f.emotions.find((e) => e !== "joy") ?? "anger";
		const join = d.silliness >= 60 && f.hate <= 1 ? pick(JOIN, seed) : pick(VALIDATE[emo], seed);
		return { plan: modifiers(mk("R10a-listen", "LISTEN", mem.modes.vent ? `they asked to just vent: listen (vent #${vents} about ${who})` : `vent #${vents} about ${who}: listen first`, { reflect, fixed1: join, ...probe() })), mem };
	}
	if (negative) {
		const emo = f.emotions.find((e) => e !== "joy") ?? "sadness";
		return { plan: modifiers(mk("R11-feeling", "LISTEN", "a feeling to be heard", { reflect, fixed1: pick(VALIDATE[emo], seed), ...probe() })), mem };
	}
	if (contentful && f.words >= 4) return { plan: modifiers(mk("R12-explore", "EXPLORE", "something to explore", { reflect, ...probe() })), mem };
	return { plan: finish(mk("R13-default", "CHAT", "nothing to probe", { fallback: pick(SHORT_REPLIES, seed), playful: d.silliness >= 65 && mem.turn % 2 === 0 && !sensitive })), mem };
}

/** Replay a whole conversation: the memory and the plan for the latest user message. Deterministic. Each turn may carry the recorded model reading of it. */
export function replay(turns: { text: string; at: number; sense?: Sense }[], perceive: (t: string, sense?: Sense) => Features, make: (at: number) => Omit<Ctx, "now">, seedGrudge: Grudges = {}): { mem: Memory; plan: Plan | undefined } {
	let mem = emptyMemory(seedGrudge);
	let plan: Plan | undefined;
	for (const t of turns) {
		const c = make(t.at);
		({ plan, mem } = step(mem, perceive(t.text, t.sense), { ...c, now: t.at }));
	}
	return { mem, plan };
}
