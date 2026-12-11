/**
 * The length judge. Ted does not have one fixed word limit: each reply gets its own range, judged from the
 * situation, and the reasons are logged so you can see why a reply was allowed to be long or kept short.
 *
 * Start from what this kind of turn usually needs, then adjust by what is going on:
 *   they wrote a lot / a little, asked for help, listed a pile of things, are in real pain, said very little back,
 *   or Ted just said a lot and they answered in a few words. A story gets room to be told.
 * Pure function: same inputs, same range.
 */
import type { Act, Plan } from "./engine.ts";

export interface Range {
	min: number;
	target: number;
	max: number;
	why: string[];
}

// [min, target, max] words for a plain case of each kind of turn.
const BASE: Record<Act, [number, number, number]> = {
	CRISIS: [0, 90, 220], CHECKIN: [0, 70, 160], PROTECT: [24, 52, 110], GRIEF: [16, 40, 90], SAVE: [4, 14, 40], META: [10, 28, 70],
	GREET: [4, 10, 28], ACK: [3, 8, 24], CHAT: [5, 16, 45], CLOSE: [8, 20, 50], CELEBRATE: [10, 26, 60],
	LISTEN: [18, 36, 80], EXPLORE: [14, 30, 70], READ: [28, 55, 110],
	HELP: [35, 70, 150], STUCK: [25, 48, 100], HYPE: [24, 48, 100],
	DECISION: [30, 62, 125], BALANCE: [30, 58, 120], CHALLENGE: [28, 54, 105], BREAK: [48, 72, 115],
};

const wc = (s: string) => (s.match(/[A-Za-z0-9']+/g) ?? []).length;

export interface Context {
	/** Words in each of the user's recent messages, newest last. */
	userWords: number[];
	/** Words in Ted's last reply, if any. */
	tedLast?: number;
}

export function judge(plan: Plan, ctx: Context): Range {
	const f = plan.features;
	const why: string[] = [];
	let [min, target, max] = BASE[plan.act];
	const scale = (k: number, reason: string) => {
		min = Math.round(min * k);
		target = Math.round(target * k);
		max = Math.round(max * k);
		why.push(`${reason} x${k}`);
	};
	const wrote = f.wordsNoLinks ?? f.words;
	if (wrote <= 5) scale(0.6, `they wrote only ${wrote} words`);
	else if (wrote >= 60) scale(1.35, `they wrote a lot (${wrote} words)`);
	else if (wrote >= 30) scale(1.15, `they wrote a fair bit (${wrote} words)`);
	if (f.asksHelp && !["CRISIS", "CHECKIN", "PROTECT", "GRIEF"].includes(plan.act)) scale(1.3, "they asked for help");
	if (plan.shorter) scale(0.6, "they asked for shorter replies");
	if (f.items >= 3) scale(1.25, `they listed ${f.items} things`);
	if (f.hate >= 2 || f.emotions.filter((e) => e !== "joy").length >= 2) scale(1.1, "strong feelings");
	const recent = ctx.userWords.slice(-2);
	if (recent.length === 2 && recent.every((w) => w <= 6) && plan.act !== "CRISIS") scale(0.75, "their last two messages were short");
	if ((ctx.tedLast ?? 0) > 55 && wrote <= 8) scale(0.7, "Ted just spoke at length and they answered in a few words");
	if (plan.story) {
		target += 30;
		max += 40;
		why.push("a story needs room to be told: +30/+40");
	}
	min = Math.max(0, Math.min(min, target));
	return { min, target, max: Math.max(max, target), why: why.length ? why : ["a plain case"] };
}

export const wordsOf = wc;
