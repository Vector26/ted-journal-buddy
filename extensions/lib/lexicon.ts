/**
 * Perception: turn one user message into Features with fixed, inspectable rules (no model call).
 * Everything the engine decides rests on these, so every pattern here has a test.
 */
import { personKey } from "./guard.ts";

export type Emotion = "anger" | "sadness" | "loneliness" | "fear" | "shame" | "guilt" | "exhaustion" | "unseen" | "confusion" | "joy";
export type Theme = "work" | "family" | "partner" | "friends" | "money" | "health" | "selfworth" | "future" | "creative";

export interface Features {
	text: string;
	words: number;
	greeting: boolean;
	farewell: boolean;
	thanks: boolean;
	crisis: 0 | 1 | 2; // 2 = explicit self-harm / suicidal; 1 = hopeless, needs a gentle direct check-in
	hate: 0 | 1 | 2 | 3; // 3 = contempt/dehumanising/wishing harm
	emotions: Emotion[];
	themes: Theme[];
	persons: string[];
	pronoun: boolean; // "he/she/they" with nobody named: resolved against the last person
	goodNews: boolean;
	decision: boolean;
	question: boolean;
	asksHelp: boolean; // "what should I do", "help me", "which one do I pick"
	dontKnow: boolean; // "i don't know" and its short cousins: they are stuck
	needsLift: boolean; // "i just wanna feel wanted / awesome", "tell me i'm doing okay", "i want some fun"
	items: number; // how many things they listed (tasks, worries): 3 or more is a pile
	blameSelf: number;
	blameOther: number;
	absolutes: number;
	links: string[]; // AppFlowy page links in the message
	wordsNoLinks: number;
	quote: string; // the most loaded clause, in the second person, <= 12 words ("your boss took credit for your work")
}

const re = (s: string) => new RegExp(s, "i");

const CRISIS2 = re(
	String.raw`\b(kill myself|killing myself|end (it all|my life)|suicid\w*|take my own life|don'?t want to (live|be alive|be here|exist|wake up)|no (point|reason) (in )?(living|going on|being alive)|want (it|everything|this) (all )?to stop|better off (dead|without me)|hurt myself|harm myself|self[- ]?harm|wish i (was|were) dead|can'?t go on|not worth living|(don'?t|do not|can'?t|cannot) see (the|any|a) (point|reason)( in| of| to)? (living|live|going on|go on|being alive|continuing|carry on|keep going|anything)|see no (point|reason)( in| to)? (living|live|going on|go on|being alive|continuing|carry on|keep going)|(what'?s|what is) the point (of|in) (living|going on|being alive)|(want|wanna) to die(?! (laughing|of (embarrassment|boredom|laughter)|from (embarrassment|laughing)))|rather be dead|life (isn'?t|is not) worth|no reason to (live|go on)|(wish|want) (i|to) (could )?(just )?(disappear|not exist|not wake up)|end(ing)? my life)\b`,
);
const CRISIS1 = re(String.raw`\b(see the point (any ?more|in (any of )?this)|hopeless|no way out|can'?t (take|do) (it|this) anymore|give up on (everything|life)|nothing matters|no point (in )?anything|i'?m a burden|everyone would be better)\b`);

const HATE3 = re(
	String.raw`\b(subhuman|scum|worthless (piece|human|person|idiot)|piece of (shit|garbage|trash)|hope (he|she|they|it)\b.{0,30}\b(dies|die|suffers?|burns?|rots?|falls apart|loses everything)|wish (him|her|them)\b.{0,20}\b(dead|gone|suffer|pain)|deserves? to (die|suffer|rot|burn)|hope (his|her|their) life falls apart|trash|human garbage)\b`,
);
const HATE2 = re(String.raw`\b(hate|hates|despise|loathe|can'?t stand|sick of (him|her|them)|furious|idiot|moron|asshole|bastard|bitch|snake|jerk|dumbass|disgusting|get (him|her|them) fired|want (him|her|them) fired|fired)\b`);
const HATE1 = re(String.raw`\b(annoy\w*|irritat\w*|frustrat\w*|ugh|pissed|fed up|angry|mad at|upset with|so rude|unfair)\b`);

const EMO: [Emotion, RegExp][] = [
	["anger", re(String.raw`\b(angry|furious|mad|pissed|rage|livid|annoyed|irritated|fed up|frustrat\w*|hate|resent\w*|jerk|idiot)\b`)],
	["unseen", re(String.raw`\b(unseen|invisible|overlooked|ignored|unappreciated|took credit|taking credit|credit for|black sheep|not valued|taken for granted|doesn'?t (notice|see) me)\b`)],
	["sadness", re(String.raw`\b(sad|depress\w*|cry\w*|crying|empty|heartbroken|grief|grieving|miss(ing)?|died|passed away|gone|devastated|down today|low)\b`)],
	["loneliness", re(String.raw`\b(lonely|alone|isolated|no one (to talk|cares)|nobody (to talk|cares|gets me))\b`)],
	["fear", re(String.raw`\b(anxious|anxiety|worried|worry|nervous|scared|afraid|terrified|panic\w*|dread|stress\w*|overwhelm\w*|overloaded|swamped|too much|(can'?t|cannot) keep track|so much going on|(brain|head|mind) (is )?(so |just )?full|full of things)\b`)],
	["shame", re(String.raw`\b(considered? (stupid|dumb|incompetent)|(feel|look|seem|think i'?m|am i) (stupid|dumb|incompetent|inadequate|like a failure|a failure)|ashamed|embarrass\w*|humiliat\w*|failure|not good enough|useless|stupid of me|worthless)\b`)],
	["guilt", re(String.raw`\b(guilty|guilt|regret\w*|my fault|i shouldn'?t have|feel bad about)\b`)],
	["exhaustion", re(String.raw`\b(tired|exhausted|drained|burn\w* out|burnout|no energy|can'?t sleep|haven'?t slept)\b`)],
	["confusion", re(String.raw`\b(confused|lost|stuck|unsure|don'?t know what to do|torn|can'?t decide|no idea what)\b`)],
	["joy", re(String.raw`\b(happy|excited|proud|thrilled|delighted|grateful|great news|celebrat\w*|so glad|over the moon)\b`)],
];

const THEMES: [Theme, RegExp][] = [
	["work", re(String.raw`\b(boss|manager|job|work|office|meeting|colleague|coworker|co-worker|promotion|salary|deadline|client|team|career|interview|fired|resign\w*)\b`)],
	["family", re(String.raw`\b(mom|mother|dad|father|parents?|brother|sister|family|grand(ma|pa|mother|father)|son|daughter|in-laws?|sibling)\b`)],
	["partner", re(String.raw`\b(wife|husband|girlfriend|boyfriend|partner|dating|marriage|married|my ex|relationship|breakup|break up)\b`)],
	["friends", re(String.raw`\b(friend|friends|roommate|buddy|bestie|neighbou?r)\b`)],
	["money", re(String.raw`\b(money|rent|debt|loan|savings|broke|salary|bills|afford|expensive)\b`)],
	["health", re(String.raw`\b(health|sick|ill|doctor|hospital|pain|sleep|diet|gym|therapy|medication|illness)\b`)],
	["selfworth", re(String.raw`\b(not good enough|failure|worthless|useless|stupid|invisible|unseen|overlooked|ignored|black sheep|disappoint\w*|impostor|imposter|nobody (likes|cares)|unlovable|ugly)\b`)],
	["future", re(String.raw`\b(future|plan|plans|goal|goals|someday|next year|what'?s next|direction|purpose|move to|moving to|abroad)\b`)],
	["creative", re(String.raw`\b(film|movie|music|band|song|writing|novel|art|painting|project|camera|shoot|edit|script|creative)\b`)],
];

const RELATIONS = String.raw`(boss|manager|supervisor|coworker|co-worker|colleague|teammate|friend|best friend|mom|mother|mum|dad|father|wife|husband|partner|girlfriend|boyfriend|ex|brother|sister|roommate|neighbou?r|professor|teacher|landlord|client|sibling|son|daughter|mother-in-law|father-in-law|cousin|uncle|aunt)`;
const MY_RELATION = new RegExp(String.raw`\b(?:my|our)\s+${RELATIONS}\b`, "gi");
const NAME_AFTER = /\b(?:with|at|about|from|to|and|by|called|named|told|asked)\s+([A-Z][a-z]{2,})\b/g;
const NOT_NAMES = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "God", "Ted", "India", "Today", "Tomorrow", "Yesterday"]);

const ASKS_HELP = re(String.raw`\b(what should i (do|say|try|pick|choose)|what do i do|how (do|should|can) i (even )?(start|begin|deal|handle|fix|figure|decide|choose)|help me|(i )?need (some )?(advice|help|a plan|direction)|trouble (understanding|deciding|figuring)|which (one )?(should i|to) (pick|choose|do|start)|which (one )?do i|can'?t (decide|choose|pick|figure)|don'?t know (what|which|where|how) (to|i should)|any (advice|ideas|suggestions)|what would you do)\b`);
const DONT_KNOW = re(String.raw`^\W*(umm+\W+|hmm+\W+|well\W+|honestly\W+)?(i )?(really |just |still )?(do not|don'?t|dont|no idea|not sure|idk|dunno|i'?m not sure)\b.{0,30}$`);
const NEEDS_LIFT = re(String.raw`\b((wanna|want to|need to|just want to) (feel|be) (wanted|goated|awesome|good about myself|proud|special|seen|valued|appreciated|loved|like a boss|strong)|feel(ing)? (wanted|goated|awesome|special|appreciated)|tell me (i'?m|i am|that i)|am i (doing (okay|ok|fine|alright|enough)|good enough|enough|on track)|(want|wanna|need) (to have |some )?(some )?fun|just (wanna|want to) (relax|play|laugh|chill|have fun))\b`);
const GREETING = re(String.raw`^\W*(hi|hello|hey|hiya|yo|sup|good (morning|evening|afternoon)|what'?s up|whats up|how are you|howdy)\b`);
const FAREWELL = re(String.raw`\b(bye|goodbye|good night|gotta go|got to go|talk (to you )?later|see you|signing off|that'?s all (for now|for today)|i'?m done for today|heading out|logging off)\b`);
const THANKS = re(String.raw`^\W*(thanks|thank you|thx|ty|cheers|appreciate it)\b`);
const GOOD_NEWS = re(String.raw`\b(got (the|a) (job|offer|promotion|raise)|passed|promoted|accepted|finished|finally (finished|did|got|managed)|won|good news|great news|it worked|i did it|got engaged|got in)\b`);
const DECISION = re(String.raw`\b(should i|shall i|whether (or not )?to|thinking (of|about) (quitting|leaving|moving|taking|breaking|asking|starting|applying)|considering|can'?t decide|torn between|do i (quit|leave|stay|take|tell|say)|quit (my|the) job|break up with|move (to|out))\b`);
const BLAME_SELF = re(String.raw`\b(my fault|i (was|am) (wrong|to blame|being unfair)|i shouldn'?t have|i messed up|i overreacted|i snapped|i should have|my bad|i (also )?did (something|it) wrong|i'?m part of|i didn'?t (listen|help|call|show up))\b`);
const BLAME_OTHER = re(String.raw`\b(his fault|her fault|their fault|because of (him|her|them)|(he|she|they) (always|never|keeps?|kept)|took credit|taking credit|made me|ruined|(he|she|they) (is|are|was|were) (so |such )?(a |an )?\w+|for no reason|nags?|blames? me)\b`);
const ABSOLUTES = re(String.raw`\b(always|never|everyone|nobody|no one|every single|constantly|all the time|for no reason|every time|completely|totally)\b`);

const STOP = new Set("about after again also because been before being could does doing don't from have having here into just like make more most much only other over really should some still such than that their them then there these they this those very want were what when where which while with would your you're been".split(" "));
export const contentWords = (t: string): string[] => (t.toLowerCase().match(/[a-z']{4,}/g) ?? []).filter((w) => !STOP.has(w));

/** How many separate things a message lists: tasks ("i have to...", "i need to...") or "a x, a y, and two z" enumerations. */
const ITEM = /\b(i (have|need|should|gotta|got to|must|also|still)|have to|need to|gotta|should be|supposed to|want to read|to read|to learn|to finish)\b|^(a|an|the|my|two|three|four|five|\d+)\s/i;
function listedItems(t: string): number {
	return t.split(/,|;|\band\b|\bthen\b/i).map((x) => x.trim()).filter((x) => wordCount(x) >= 3 && ITEM.test(x)).length;
}

const wordCount = (t: string) => (t.match(/[A-Za-z0-9']+/g) ?? []).length;

/** "my boss took credit for my work" -> "your boss took credit for your work" (a plain, rule-based person swap). */
export function toSecondPerson(s: string): string {
	return s
		.replace(/\bI'm\b/gi, "you're")
		.replace(/\bI've\b/gi, "you've")
		.replace(/\bI'll\b/gi, "you'll")
		.replace(/\bI'd\b/gi, "you'd")
		.replace(/\bI am\b/gi, "you are")
		.replace(/\bI\b/g, "you")
		.replace(/\bmyself\b/gi, "yourself")
		.replace(/\bmy\b/gi, "your")
		.replace(/\bmine\b/gi, "yours")
		.replace(/\bme\b/gi, "you")
		.replace(/\bwe\b/gi, "you and they")
		.replace(/\s+/g, " ")
		.trim();
}

const LOAD = [HATE3, HATE2, HATE1, ...EMO.map(([, r]) => r), BLAME_OTHER, BLAME_SELF];
/** The clause carrying the most feeling, short enough to echo back; "" when there is nothing worth echoing. */
export function pickQuote(text: string): string {
	const clauses = text
		.split(/[.!?;\n]+|,|\bbut\b|\band then\b/i)
		.map((c) => c.trim())
		.filter((c) => wordCount(c) >= 3);
	let best = "";
	let bestScore = -1;
	for (const c of clauses) {
		const score = LOAD.reduce((n, r) => n + (r.test(c) ? 1 : 0), 0) * 10 + Math.min(wordCount(c), 12);
		if (score > bestScore) [best, bestScore] = [c, score];
	}
	const w = best.split(/\s+/);
	const quote = w.length ? toSecondPerson(w.slice(0, 12).join(" ")).replace(/[,:;"]+$/g, "") : "";
	return SLURS.test(quote) || HATE3.test(quote) ? "" : quote; // never echo an insult back (non-reinforcement)
}

function personsIn(text: string): string[] {
	const out: string[] = [];
	for (const m of text.matchAll(MY_RELATION)) out.push(personKey(m[0]));
	for (const m of text.matchAll(NAME_AFTER)) if (!NOT_NAMES.has(m[1])) out.push(personKey(m[1]));
	return [...new Set(out.filter(Boolean))];
}

const APP_LINK = /https?:\/\/[^\s<>"']+\/app\/[0-9a-f-]{36}\/[0-9a-f-]{36}[^\s<>"']*/gi;

export function perceive(raw: string): Features {
	const text = raw.trim();
	const links = text.match(APP_LINK) ?? [];
	const prose = text.replace(APP_LINK, " ");
	const words = wordCount(prose);
	const hate = HATE3.test(text) ? 3 : HATE2.test(text) ? 2 : HATE1.test(text) ? 1 : 0;
	const emotions = EMO.filter(([, r]) => r.test(text)).map(([e]) => e);
	const themes = THEMES.filter(([, r]) => r.test(text)).map(([t]) => t);
	const persons = personsIn(text);
	const count = (r: RegExp) => (text.match(new RegExp(r.source, "gi")) ?? []).length;
	const negative = emotions.some((e) => e !== "joy");
	return {
		text,
		words,
		greeting: words <= 7 && GREETING.test(text),
		farewell: words <= 14 && FAREWELL.test(text),
		thanks: words <= 6 && THANKS.test(text),
		crisis: CRISIS2.test(text) ? 2 : CRISIS1.test(text) ? 1 : 0,
		hate,
		emotions,
		themes,
		persons,
		pronoun: persons.length === 0 && /\b(he|him|his|she|her|they|them|their)\b/i.test(text),
		goodNews: (emotions.includes("joy") || GOOD_NEWS.test(text)) && !negative && hate === 0,
		decision: DECISION.test(text),
		question: /\?/.test(text),
		asksHelp: ASKS_HELP.test(text),
		dontKnow: DONT_KNOW.test(prose.trim()),
		needsLift: NEEDS_LIFT.test(text),
		items: listedItems(prose),
		blameSelf: count(BLAME_SELF),
		blameOther: count(BLAME_OTHER),
		absolutes: count(ABSOLUTES),
		links: [...new Set(links)],
		wordsNoLinks: wordCount(prose),
		quote: pickQuote(prose),
	};
}

/** Words from the hate lexicon that a reply must never repeat back (non-reinforcement rule). */
export const SLURS = re(String.raw`\b(idiot|moron|asshole|bastard|bitch|snake|jerk|dumbass|scum|trash|garbage|subhuman|worthless|disgusting)\b`);
