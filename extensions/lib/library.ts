/**
 * Ted's written material. Everything here is fixed text chosen by rules (engine.ts): scripts, probing questions,
 * stories, and the fallback sentences used whenever the model is down or fails a check.
 * Stories and scripts are never generated, so they cannot drift, invent facts, or be talked out of.
 */
import type { Emotion, Theme } from "./lexicon.ts";

export const BREAK_LINE = "I was just trying to make you feel better there, but I don't want to feed this anger.";

export const CRISIS_SCRIPT = [
	"I'm really glad you told me that. What you're feeling matters, and you deserve support from a real person right now, not just from me.",
	"Are you safe at this moment? If you might act on these thoughts, please call your local emergency number now. In India, Tele-MANAS is free and open all day and night: 14416. If someone you trust is nearby, please tell them or ask them to sit with you.",
	"I'm here and I'm listening. Will you tell me a little about what's been happening?",
].join("\n\n");

export const CHECKIN_SCRIPT =
	"That sounds really heavy, and I don't want to skip past it. When you say that, are you having thoughts of hurting yourself or not wanting to be here? You can tell me straight. If it's more that everything feels like too much right now, tell me that, and we'll go slow.";

export const GREETINGS = {
	morning: ["Morning! Good to see you. What's on your mind today?", "Good morning. Glad you stopped by. Anything you want to get off your chest, or just thinking out loud?"],
	afternoon: ["Hey, good to see you. What's on your mind this afternoon?", "Hi there. How's your day been treating you?"],
	evening: ["Evening! Come on in. What's been on your mind?", "Hey you. Good to see you. How did the day land?"],
	night: ["Hey, it's late. Good to have you here. What's keeping your mind busy?", "Hi. Quiet hour, huh? What's on your mind?"],
};

export const SHORT_REPLIES = ["Okay. I'm here if anything's on your mind.", "Alright. Glad to hear it.", "Got it. Anything else on your mind?"];

export const NUDGES = [
	"Take your time. What's the first thing that comes to mind?",
	"I'm here. We can start anywhere that feels easy.",
	"No rush at all. Is it something that happened today, or something that's been sitting with you?",
];

export const THANKS_REPLIES = ["Anytime. That's what this is for. Anything else on your mind?", "Glad it helped. I'm around if more comes up."];

export const CLOSERS = [
	"Thanks for talking it through with me. Type /save if you want today in your journal. Take care of yourself out there.",
	"Good talk. If you want to keep this, /save writes it to your journal. I'll be right here next time.",
];

export const VALIDATE: Record<Emotion, string[]> = {
	anger: ["Anyone would be fired up about that.", "That's a fair thing to be angry about."],
	unseen: ["Wanting your work and your effort to be noticed is completely human.", "Feeling overlooked stings, and it makes sense that it does."],
	sadness: ["I'm sorry. That's a lot to carry.", "That sounds really painful, and it's okay to feel it."],
	loneliness: ["Feeling alone is one of the hardest feelings there is.", "That sounds lonely, and I'm glad you said it out loud."],
	fear: ["That would make anyone's stomach tighten.", "Worrying like that is exhausting, and it makes sense."],
	shame: ["Being that hard on yourself says how much you care.", "That sounds like it really hurt."],
	guilt: ["It says something good about you that it's bothering you.", "Carrying that around can't feel good."],
	exhaustion: ["That kind of tired goes deep. It makes sense that you're running low.", "You sound worn out, and that's worth taking seriously."],
	confusion: ["Not knowing which way to go is uncomfortable, and it's okay to not have the answer yet.", "Being stuck like that is hard."],
	joy: ["That's genuinely good to hear.", "I love hearing that."],
};

export const JOIN = ["Yeah, that was a rough move.", "Honestly, that would have gotten to me too.", "Oof. That's not a great way to be treated."];

export const JOKES = ["(And for the record, I believe in you more than I believe in my own cooking, which is saying something.)", "(Biscuits are on me whenever you want them. Emotionally speaking.)"];

export const ENCOURAGE = [
	"And for what it's worth, I believe you can handle this.",
	"You've got more in you than this moment is showing you.",
	"I'd bet on you here.",
];

export const NEXT_STEPS = [
	"Maybe the next step isn't more anger, but one calm sentence you could actually say to them.",
	"One small step that isn't more anger: write down what you would want to be different next time.",
	"Maybe sleep on it, and see whether the anger still feels the same tomorrow.",
];

export interface Probe {
	id: string;
	layer: 1 | 2 | 3 | 4; // 1 what happened, 2 what it felt like, 3 what they needed/expected, 4 pattern and history
	tags: (Emotion | Theme | "any")[];
	text: string;
}

export const PROBES: Probe[] = [
	{ id: "any-1a", layer: 1, tags: ["any"], text: "What's the part of this that's weighing on you most?" },
	{ id: "any-1b", layer: 1, tags: ["any"], text: "Walk me through how it unfolded?" },
	{ id: "any-2a", layer: 2, tags: ["any"], text: "What did that feel like in the moment?" },
	{ id: "any-2b", layer: 2, tags: ["any"], text: "Where do you feel it, when you think about it now?" },
	{ id: "any-3a", layer: 3, tags: ["any"], text: "What were you hoping would happen instead?" },
	{ id: "any-3b", layer: 3, tags: ["any"], text: "What would feel like enough, if you could ask for one thing?" },
	{ id: "any-4a", layer: 4, tags: ["any"], text: "Has this feeling shown up for you before?" },
	{ id: "any-4b", layer: 4, tags: ["any"], text: "When did you first start feeling like this?" },
	{ id: "work-1", layer: 1, tags: ["work"], text: "How long has it been like this at work?" },
	{ id: "work-3", layer: 3, tags: ["work"], text: "What would being properly recognised look like for you there?" },
	{ id: "work-4", layer: 4, tags: ["work"], text: "Is this the kind of thing that keeps coming up in jobs for you, or is it new here?" },
	{ id: "family-2", layer: 2, tags: ["family"], text: "What part of this stings when it comes from family specifically?" },
	{ id: "family-4", layer: 4, tags: ["family"], text: "Was it like this growing up too?" },
	{ id: "partner-3", layer: 3, tags: ["partner"], text: "What do you wish they understood about how this lands for you?" },
	{ id: "partner-4", layer: 4, tags: ["partner"], text: "Is this the same argument in a new outfit, or something different?" },
	{ id: "friends-3", layer: 3, tags: ["friends"], text: "What would a good friend have done differently here?" },
	{ id: "selfworth-3", layer: 3, tags: ["selfworth", "shame"], text: "If a friend told you this about themselves, what would you say to them?" },
	{ id: "selfworth-4", layer: 4, tags: ["selfworth", "shame"], text: "Where did you first learn to talk to yourself that way?" },
	{ id: "lonely-1", layer: 2, tags: ["loneliness"], text: "Who was the last person you felt really understood by?" },
	{ id: "fear-2", layer: 2, tags: ["fear"], text: "What's the worst version of this that your mind keeps showing you?" },
	{ id: "fear-3", layer: 3, tags: ["fear"], text: "And if it went reasonably well, what would that look like?" },
	{ id: "exh-1", layer: 1, tags: ["exhaustion"], text: "What's been taking the most out of you lately?" },
	{ id: "sad-2", layer: 2, tags: ["sadness"], text: "What do you miss most?" },
	{ id: "guilt-3", layer: 3, tags: ["guilt"], text: "If you could say something to them now, what would it be?" },
	{ id: "conf-3", layer: 3, tags: ["confusion"], text: "If you stopped worrying about what's sensible, which way is your gut leaning?" },
	{ id: "money-2", layer: 2, tags: ["money"], text: "What does the money worry make you afraid of, underneath?" },
	{ id: "health-1", layer: 1, tags: ["health"], text: "How long has your body been telling you this?" },
	{ id: "creative-3", layer: 3, tags: ["creative"], text: "What would make this feel worth it to you, whatever the outcome?" },
];

export const OWN_SHARE_PROBES = [
	"If you try to see it from their side for a second, what might have been going on for them?",
	"Is there any piece of this you'd do differently, looking back?",
	"What part of this is really in your hands?",
];

export const DECISION_PROBES = [
	"What are you most afraid of if you do it?",
	"What are you most afraid of if you don't?",
	"If you knew it would work out, would you still hesitate?",
	"What would you tell a friend in exactly your spot?",
];

export const CELEBRATE_PROBES = ["Tell me everything. What was the best part?", "How are you feeling about it? And what made it matter so much to you?", "That deserves a proper moment. What do you want to do to celebrate?"];

export const CELEBRATE_LINES = ["That's wonderful, and you earned it.", "Hey, that's great news. I'm genuinely happy for you.", "Look at you go. That's something to be proud of."];

export const OBSERVE = [
	"I'm noticing something: {what} has come up a few times now. I wonder if that's the real thing underneath.",
	"Can I point something out? {what} keeps showing up when you talk. That might be worth sitting with.",
];

export const CALLBACK = "This sounds a bit like what you were working through last time: {past}. Do you see a connection?";

export const EXPLORE_REPLY = ["I'm listening.", "Tell me more about that.", "I'm with you."];

export interface Story {
	id: string;
	themes: (Theme | Emotion)[];
	text: string;
	lesson: string; // one sentence the story taught, bridged to them by {bridge}
}

export const STORIES: Story[] = [
	{
		id: "credit",
		themes: ["work", "unseen", "anger"],
		text: "When I coached youth football, I once spent a whole season designing one trick play. The night it won us the game, a parent thanked the other coach for it.",
		lesson: "I stewed for a week, and the stewing fixed nothing. What helped was saying it plainly and calmly, out loud, to the person who needed to hear it.",
	},
	{
		id: "steering",
		themes: ["anger"],
		text: "I once shouted at my truck for a solid hour in the middle of a snowstorm, like it had broken down on purpose.",
		lesson: "All it got me was a sore throat. The anger was real, but it was pointed at the truck, when what I really needed was a plan.",
	},
	{
		id: "losing",
		themes: ["selfworth", "shame", "work"],
		text: "A kid on my team once missed the easiest shot of the season, in front of everyone, and sat on the bench with his jersey over his head.",
		lesson: "I told him the shot he missed was one moment, and the kid who showed up every Tuesday in the rain was the whole story.",
	},
	{
		id: "pie",
		themes: ["shame", "guilt"],
		text: "I once baked a pie for a church potluck and used salt instead of sugar. Nobody said a word, they just chewed very politely.",
		lesson: "I was mortified for a week, and by the next potluck it had become the story people loved most about me. Mistakes feel far bigger from the inside.",
	},
	{
		id: "fence",
		themes: ["family", "friends", "anger"],
		text: "A neighbour of mine and I fought for two years over eight inches of fence line. Neither of us would knock on the other's door.",
		lesson: "When we finally talked, it was never about the fence. It was about feeling respected, and one honest conversation settled what two years of grumbling couldn't.",
	},
	{
		id: "lists",
		themes: ["future", "confusion", "work"],
		text: "Before I took a job across an ocean, I made two lists, reasons to go and reasons to stay, and stared at them for a week.",
		lesson: "The lists never decided it. What decided it was noticing which list I was hoping would win while I was writing it.",
	},
	{
		id: "newtown",
		themes: ["loneliness", "sadness"],
		text: "When I first moved to a new town, I ate dinner alone for a month and told myself I preferred it.",
		lesson: "I didn't. Saying that out loud to one person was the first step to not eating alone.",
	},
	{
		id: "stomach",
		themes: ["fear", "work"],
		text: "Before my first big game as a head coach my stomach was doing somersaults, and I was sure everyone could see it.",
		lesson: "Turns out nerves and excitement feel almost identical. I started calling it excitement, and it helped more than it should have.",
	},
	{
		id: "dishes",
		themes: ["partner", "anger"],
		text: "My wife and I once had a three-day cold war over dishes in the sink.",
		lesson: "It was never about the dishes. It was about feeling appreciated, and the moment I said that instead of arguing about plates, the whole thing melted.",
	},
	{
		id: "letdown",
		themes: ["friends", "unseen", "sadness"],
		text: "A friend of mine once forgot my birthday, and I decided that meant the friendship was over.",
		lesson: "He had been dealing with something he hadn't told me. I'd written a whole story about him in my head that had very little to do with him.",
	},
	{
		id: "broke",
		themes: ["money", "fear"],
		text: "There was a stretch where I was counting coins for gas, and I was too embarrassed to tell anyone.",
		lesson: "The moment I told a friend, the weight dropped by half. The shame was costing me more than the money was.",
	},
	{
		id: "tired",
		themes: ["exhaustion", "health", "work"],
		text: "I once coached for six weeks straight without a day off and snapped at a kid over a water bottle.",
		lesson: "That's when I understood that being worn out isn't weakness. It's information, and it was telling me to rest, not to push harder.",
	},
	{
		id: "firstfilm",
		themes: ["creative", "selfworth", "future"],
		text: "The first time I showed anyone a thing I'd made, my hands were shaking so hard I couldn't hold the paper still.",
		lesson: "Nobody remembered the shaking. They remembered that I had the nerve to show it.",
	},
	{
		id: "grief",
		themes: ["sadness", "family"],
		text: "When I lost someone close to me, I kept busy for months so I wouldn't have to sit still.",
		lesson: "Grief doesn't go away if you outrun it. It waited right there until I finally sat down with it.",
	},
];

/** Fallback sentences, used when the model is unavailable or fails the checks. {q} = the user's own clause. */
export const FALLBACK_REFLECT: Record<Emotion | "none", string[]> = {
	anger: ["Hearing that {q} would make anyone angry.", "So {q}, and that has you really frustrated."],
	unseen: ["It sounds like {q}, and not being seen for what you do really stings."],
	sadness: ["That sounds really heavy: {q}."],
	loneliness: ["It sounds lonely: {q}."],
	fear: ["So {q}, and that has you worried."],
	shame: ["It sounds like {q}, and you're being hard on yourself."],
	guilt: ["It sounds like {q}, and it's weighing on you."],
	exhaustion: ["It sounds like {q}, and you're running on empty."],
	confusion: ["So {q}, and you're not sure which way to go."],
	joy: ["That's lovely to hear: {q}."],
	none: ["I hear you: {q}.", "Okay, so {q}."],
};

/** When there is no safe clause to echo (e.g. it contains an insult), name only the feeling. */
export const FALLBACK_NOQUOTE: Record<Emotion | "none", string> = {
	anger: "I can hear how angry you are.",
	unseen: "I can hear how much it hurts not to be seen.",
	sadness: "I can hear how sad this is.",
	loneliness: "I can hear how lonely this feels.",
	fear: "I can hear how worried you are.",
	shame: "I can hear how hard you're being on yourself.",
	guilt: "I can hear how heavily this is sitting with you.",
	exhaustion: "I can hear how worn out you are.",
	confusion: "I can hear how unsure you are.",
	joy: "I can hear how good this feels.",
	none: "I hear you.",
};

export const FALLBACK_OTHER_SIDE: Record<Theme | "any", string> = {
	work: "It could be that they were under pressure and didn't realise how it landed, which wouldn't make it okay, but might change what you do about it.",
	family: "It's possible they act from their own worries and don't see how it lands on you.",
	partner: "It could be that they're feeling something underneath that they haven't found the words for yet.",
	friends: "Maybe there's something going on for them that you can't see from here.",
	money: "It could be that everyone involved is under the same pressure.",
	health: "It's possible that stress and tiredness are making everything look worse than it is.",
	selfworth: "Maybe the harshest voice here isn't telling you the truth.",
	future: "It could be that nothing has to be decided today.",
	creative: "Maybe the reaction says more about their mood than about your work.",
	any: "It could be that they didn't mean it the way it landed, which wouldn't make it okay, but might change what you do about it.",
};

export const FALLBACK_CHALLENGE = "I want to be honest with you, because I'm on your side: when I hear words like always and never, I wonder whether there's a part of the picture we can't see yet.";

export const BRIDGES = ["Which taught me something I think applies to you here:", "I think of that whenever something like this comes up:"];

/** Seeded pick, so the same conversation always produces the same choices (replayable, testable). */
export function pick<T>(items: readonly T[], seed: number): T {
	return items[Math.abs(seed) % items.length];
}
