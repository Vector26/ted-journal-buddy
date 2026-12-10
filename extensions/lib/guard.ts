/**
 * Venting guardrail: a per-person grudge score, kept in code so the break does not depend on the model's mood.
 * Each vent turn adds weight by hate intensity (0 none, 1 grumble, 2 anger, 3 contempt/dehumanising);
 * the score halves every HALF_LIFE_MS. Past THRESHOLD (or any intensity 3) Ted steps out of the venting once,
 * then the score drops to COOLDOWN so he does not repeat the break on every following turn.
 */
export const HALF_LIFE_MS = 3 * 24 * 3600 * 1000;
export const THRESHOLD = 6;
export const COOLDOWN = 2;
const ADD = [0, 1, 2.5, 4] as const;

export type Grudges = Record<string, { score: number; at: number }>;

export function decayed(g: Grudges, person: string, now: number): number {
	const e = g[person];
	return e ? e.score * 0.5 ** (Math.max(0, now - e.at) / HALF_LIFE_MS) : 0;
}

/** Record one vent turn about `person`; returns whether Ted must break out of the venting now. */
export function ventAbout(g: Grudges, person: string, intensity: number, now: number): boolean {
	const i = Math.max(0, Math.min(3, Math.round(intensity))) as 0 | 1 | 2 | 3;
	const score = decayed(g, person, now) + ADD[i];
	if (i === 3 || score >= THRESHOLD) {
		g[person] = { score: COOLDOWN, at: now };
		return true;
	}
	g[person] = { score, at: now };
	return false;
}

const PLACEHOLDER = /^(none|null|na|n a|unknown|nobody|no one|someone|person|the person|him|her|he|she|they|them|.*mention.*|.*unspecified.*)$/;

/** Normalise a name so "My boss", "my boss." and "Boss" are one person; "" when nobody usable is named (placeholders, pronouns). */
export function personKey(raw: unknown): string {
	const k = String(raw ?? "")
		.toLowerCase()
		.replace(/[^a-z0-9 ]/g, " ")
		.replace(/^\s*(my|the|our)\s+/, "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 40);
	return PLACEHOLDER.test(k) ? "" : k;
}

/** Who this turn is about: the named person, else whoever the last vent was about, else one shared "someone" bucket,
 *  so an unnamed "he" still counts toward the same grudge instead of resetting it. */
export function resolvePerson(raw: unknown, last: string): string {
	return personKey(raw) || last || "someone";
}
