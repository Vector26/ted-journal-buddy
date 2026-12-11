/**
 * Ted's written material. Everything here is fixed text chosen by rules (engine.ts): scripts, probing questions,
 * stories, and the fallback sentences used whenever the model is down or fails a check.
 * Stories and scripts are never generated, so they cannot drift, invent facts, or be talked out of.
 */
import type { Emotion, Theme } from "./lexicon.ts";

export const BREAK_LINE = "I was just trying to make you feel better there, but I don't want to feed this anger.";

/** Where to turn in an emergency. Set TED_HELPLINE to a sentence with your country's line (the setup wizard asks). */
export const DEFAULT_HELPLINE = "A crisis line in your country can help too: findahelpline.com lists them.";
export const DEFAULT_ABUSE_LINE = "If you are in danger right now, please call your local emergency number.";

export const crisisScript = (helpline = DEFAULT_HELPLINE): string =>
	[
		"I'm really glad you told me that. What you're feeling matters, and you deserve support from a real person right now, not just from me.",
		`Are you safe at this moment? If you might act on these thoughts, please call your local emergency number now. ${helpline} If someone you trust is nearby, please tell them or ask them to sit with you.`,
		"I'm here and I'm listening. Will you tell me a little about what's been happening?",
	].join("\n\n");

export const CHECKIN_SCRIPT =
	"That sounds really heavy, and I don't want to skip past it. When you say that, are you having thoughts of hurting yourself or not wanting to be here? You can tell me straight. If it's more that everything feels like too much right now, tell me that, and we'll go slow.";

/** The same question asked again, because it is the second time things have sounded this heavy. */
export const CHECKIN_AGAIN = "That's twice now that things have sounded this heavy, and I'd rather ask than guess: are you having thoughts of hurting yourself or not wanting to be here? A straight answer is fine, and so is 'I don't know'.";

/** They told Ted how to talk. Ted says so honestly, and the engine really does it for the rest of the chat. */
export function feedbackReply(kinds: string[]): string {
	const noQ = kinds.includes("noQuestions");
	const short = kinds.includes("shorter");
	const bad = kinds.includes("complaint");
	if (noQ && bad) return "Fair, that wasn't helping. No more questions from me: I'll just say what I think, and you tell me if it's off.";
	if (noQ) return "Fair enough. No more questions from me for now. I'll say what I think instead.";
	if (short) return "Got it. Shorter from here.";
	return "Fair enough, that wasn't helpful. Do you want me to just listen, or to tell you what I really think?";
}

/** They took it back ("just kidding") after saying something serious: ask once more, plainly. */
export const RETRACT_SCRIPT = "I'm glad if it was a joke, I really am. I'd still rather ask twice than skip past it: are you safe right now? And if any of it was real, you don't have to take it back for my sake.";

/** They answered the check-in with no: believe them, stay close, keep it gentle. */
export const AFTER_NO = "Thank you for telling me straight. I'm glad you're safe, and I'm staying right here.";

/** First time they tell Ted someone is hurting or violating them. Fixed on purpose: believe them, say it is not their fault, ask about safety. */
export const protectScript = (line = DEFAULT_ABUSE_LINE): string =>
	[
		"I'm so sorry. I believe you. That is not okay, and none of it is your fault.",
		`Are you safe right now, and is it safe to talk about this here? ${line} If you can, tell one person you trust what's going on.`,
		"I'm listening. Say as much or as little as you want.",
	].join("\n\n");

/** What Ted may truthfully say about himself. */
export const BOT_REPLY = "Fair. I'm a program running on your computer, not a person, and sometimes it shows. Tell me what's off (shorter, fewer questions, just listening) and I'll change it for the rest of this chat.";
export const memoryReply = (last?: string): string =>
	`Only a little. I remember this chat${last ? `, plus the short notes from chats you've saved before (the last one was "${last}")` : ", plus short notes from chats you've saved before"}. I don't keep anything else, and I only write to your journal when you type /save or when you leave.`;

export const GREETINGS = {
	morning: ["Morning! Good to see you. What's on your mind today?", "Good morning. Glad you stopped by. Anything you want to get off your chest, or just thinking out loud?"],
	afternoon: ["Hey, good to see you. What's on your mind this afternoon?", "Hi there. How's your day been treating you?"],
	evening: ["Evening! Come on in. What's been on your mind?", "Hey you. Good to see you. How did the day land?"],
	night: ["Hey, it's late. Good to have you here. What's keeping your mind busy?", "Hi. Quiet hour, huh? What's on your mind?"],
};

export const SHORT_REPLIES = ["Okay. I'm here if anything's on your mind.", "Alright. Glad to hear it.", "Got it. Anything else on your mind?"];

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

export const JOIN = ["Yeah, that was a rough move.", "Honestly, that would have gotten to me too.", "That's not a great way to be treated."];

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


export interface Story {
	id: string;
	themes: (Theme | Emotion)[];
	text: string;
	lesson: string; // one sentence the story taught, bridged to them by {bridge}
}

/** Little made-up stories about other people. Ted tells them as stories, never as things that happened to him. */
export const STORIES: Story[] = [
	{
		id: "credit",
		themes: ["work", "unseen", "anger"],
		text: "There's a youth football coach who spent a whole season designing one trick play. The night it won them the game, a parent thanked the other coach for it.",
		lesson: "He stewed for a week, and the stewing fixed nothing. What helped was saying it plainly and calmly, out loud, to the person who needed to hear it.",
	},
	{
		id: "steering",
		themes: ["anger"],
		text: "A fellow once shouted at his truck for a solid hour in the middle of a snowstorm, like it had broken down on purpose.",
		lesson: "All it got him was a sore throat. The anger was real, but it was pointed at the truck, when what he really needed was a plan.",
	},
	{
		id: "losing",
		themes: ["selfworth", "shame", "work"],
		text: "A kid on a youth team once missed the easiest shot of the season, in front of everyone, and sat on the bench with his jersey over his head.",
		lesson: "His coach told him the shot he missed was one moment, and the kid who showed up every Tuesday in the rain was the whole story.",
	},
	{
		id: "pie",
		themes: ["shame", "guilt"],
		text: "Someone baked a pie for a church potluck and used salt instead of sugar. Nobody said a word, they just chewed very politely.",
		lesson: "She was mortified for a week, and by the next potluck it had become the story people loved most about her. Mistakes feel far bigger from the inside.",
	},
	{
		id: "fence",
		themes: ["family", "friends", "anger"],
		text: "Two neighbours fought for two years over eight inches of fence line, and neither would knock on the other's door.",
		lesson: "When they finally talked, it was never about the fence. It was about feeling respected, and one honest conversation settled what two years of grumbling couldn't.",
	},
	{
		id: "lists",
		themes: ["future", "confusion", "work"],
		text: "Before a man took a job across an ocean, he made two lists, reasons to go and reasons to stay, and stared at them for a week.",
		lesson: "The lists never decided it. What decided it was noticing which list he was hoping would win while he was writing it.",
	},
	{
		id: "newtown",
		themes: ["loneliness"],
		text: "A woman moved to a new town and ate dinner alone for a month, telling herself she preferred it.",
		lesson: "She didn't. Saying that out loud to one person was her first step to not eating alone.",
	},
	{
		id: "stomach",
		themes: ["fear", "work"],
		text: "A rookie head coach's stomach was doing somersaults before his first big game, and he was sure everyone could see it.",
		lesson: "Turns out nerves and excitement feel almost identical. He started calling it excitement, and it helped more than it should have.",
	},
	{
		id: "dishes",
		themes: ["partner", "anger"],
		text: "A couple once had a three-day cold war over dishes in the sink.",
		lesson: "It was never about the dishes. It was about feeling appreciated, and the moment one of them said that instead of arguing about plates, the whole thing melted.",
	},
	{
		id: "letdown",
		themes: ["friends", "unseen"],
		text: "A man's friend forgot his birthday, and he decided that meant the friendship was over.",
		lesson: "The friend had been dealing with something he hadn't told him. He'd written a whole story about his friend in his head that had very little to do with the friend.",
	},
	{
		id: "broke",
		themes: ["money", "fear"],
		text: "There was a stretch where a guy was counting coins for gas and was too embarrassed to tell anyone.",
		lesson: "The moment he told a friend, the weight dropped by half. The shame was costing him more than the money was.",
	},
	{
		id: "tired",
		themes: ["exhaustion", "health", "work"],
		text: "A coach once worked six weeks straight without a day off and snapped at a kid over a water bottle.",
		lesson: "That's when he understood that being worn out isn't weakness. It's information, and it was telling him to rest, not to push harder.",
	},
	{
		id: "firstfilm",
		themes: ["creative", "selfworth", "future"],
		text: "The first time a young filmmaker showed anyone a thing she'd made, her hands were shaking so hard she couldn't hold the paper still.",
		lesson: "Nobody remembered the shaking. They remembered that she had the nerve to show it.",
	},
];

/** Fallback sentences, used when the model is unavailable or fails the checks. {q} = the user's own clause. */
export const FALLBACK_REFLECT: Record<Emotion | "none", string[]> = {
	anger: ["Ugh. {Q}? I'd be steaming too.", "Well. {Q}. That would get to me too."],
	unseen: ["Hm. {Q}. Not being seen stings."],
	sadness: ["Oh, I'm sorry. {Q}."],
	loneliness: ["That's a lonely spot. {Q}."],
	fear: ["Okay. {Q}. That would have my stomach in knots too."],
	shame: ["Hey, easy on yourself. {Q}."],
	guilt: ["Mm. {Q}. That's weighing on you."],
	exhaustion: ["You're running on fumes. {Q}."],
	confusion: ["Stuck, huh? {Q}."],
	joy: ["Hey, nice! {Q}."],
	none: ["Okay. {Q}.", "Got it. {Q}."],
};

/** When there is no safe clause to echo (e.g. it contains an insult), name only the feeling. */
export const FALLBACK_NOQUOTE: Record<Emotion | "none", string> = {
	anger: "Wow. You're really angry, and that's allowed.",
	unseen: "That one really stings, being overlooked.",
	sadness: "I'm sorry. That's a sad one.",
	loneliness: "That's a lonely feeling. I'm glad you said it.",
	fear: "Okay, that's a lot of worry.",
	shame: "Hey, go easy on yourself.",
	guilt: "That's sitting heavy on you.",
	exhaustion: "You sound worn out.",
	confusion: "Not knowing which way to go is no fun.",
	joy: "That feels good, doesn't it?",
	none: "Okay. I'm listening.",
};

export const FALLBACK_OTHER_SIDE: Record<Theme | "any", string> = {
	work: "Maybe they were under pressure and didn't see how it landed. Doesn't make it okay, but it might change what you do next.",
	family: "Maybe they're acting from their own worries and can't see how it lands on you.",
	partner: "Maybe there's something underneath for them that they can't find the words for yet.",
	friends: "Maybe something's going on for them that you can't see from here.",
	money: "Maybe everyone involved is feeling the same squeeze.",
	health: "Maybe being this tired is making everything look worse than it is.",
	selfworth: "Maybe the harshest voice in the room isn't telling you the truth.",
	future: "Maybe nothing has to be decided today.",
	creative: "Maybe their reaction says more about their mood than about your work.",
	any: "Maybe they didn't mean it the way it landed. Doesn't make it okay, but it might change what you do next.",
};

export const FALLBACK_GRIEF = "I'm so sorry. There's nothing you need to fix or explain here. I'm with you, and if you want to tell me about them, I'd like to hear it.";
export const FALLBACK_PROTECT = "I believe you. That's not okay, and it's not your fault. Are you safe right now?";
export const FALLBACK_CARE = "I'm here, and I'm listening. Take your time.";
export const FALLBACK_REFER = "One more thing, said kindly: a doctor or a counsellor is a good person to have in your corner for this. You don't have to be at rock bottom to talk to one.";
export const FALLBACK_HELP_MORE = "Happy to think it through with you. What's on the pile?";
export const FALLBACK_HELP = "Here's my honest take: keep it small. Pick the one thing that would make tomorrow easier, do just that, and get some sleep. The rest can wait. Does that feel doable?";
export const FALLBACK_STUCK = "No worries, we don't have to decide it right now. Pick whichever would take the least effort and give it ten minutes. I'd go with that.";
export const FALLBACK_HYPE = "Hey, you're carrying more than most people would, and you're still showing up. That counts. Give yourself some credit today.";

export const FALLBACK_CHALLENGE = "Can I be honest? \"Always\" and \"never\" are big words. I wonder what's hiding behind them.";

export const BRIDGES = ["Which taught me something:", "Here's what I took from it:"];

/** Seeded pick, so the same conversation always produces the same choices (replayable, testable). */
export function pick<T>(items: readonly T[], seed: number): T {
	return items[Math.abs(seed) % items.length];
}
