/**
 * Perception: turn one user message into Features with fixed, inspectable rules.
 * Everything the engine decides rests on these, so every pattern here has a test.
 *
 * Words can only ever be a first net. A model reading (`Sense`, see sense.ts) may be merged in, and it can only ADD
 * safety signals (risk, abuse, grief, low mood), never remove one the words already caught.
 */
import { personKey } from "./guard.ts";

export type Emotion = "anger" | "sadness" | "loneliness" | "fear" | "shame" | "guilt" | "exhaustion" | "unseen" | "confusion" | "joy";
export type Theme = "work" | "family" | "partner" | "friends" | "money" | "health" | "selfworth" | "future" | "creative";
export type Feedback = "vent" | "noQuestions" | "shorter" | "advice" | "complaint";

/** What a model reading of one message may add (validated in sense.ts). */
export interface Sense {
	risk: 0 | 1 | 2;
	abuse: boolean;
	grief: boolean;
	low: boolean;
	emotion: Emotion | "none";
}

export interface Features {
	text: string;
	words: number;
	greeting: boolean;
	farewell: boolean;
	thanks: boolean;
	crisis: 0 | 1 | 2; // 2 = explicit self-harm / suicidal; 1 = hopeless, needs a gentle direct check-in
	abuse: boolean; // someone hits, threatens, touches, stalks, controls or harasses them (now or in the past)
	grief: boolean; // someone died
	lowKinds: string[]; // signs of a long low stretch: interest, sleep, appetite, numb, withdrawn, energy, duration, selfhate, cope
	eating: boolean; // going without food, or proud of it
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
	saveIntent: boolean; // "save this to my journal"
	meta: "bot" | "memory" | ""; // they ask what Ted is, or what he remembers
	feedback: Feedback[]; // how they want Ted to talk ("just let me be mad", "stop asking questions")
	retract: boolean; // "just kidding", "never mind", "lol sorry"
	affirm: boolean; // starts with yes
	negate: boolean; // starts with no
	items: number; // how many things they listed (tasks, worries): 3 or more is a pile
	blameSelf: number;
	blameOther: number;
	absolutes: number;
	links: string[]; // AppFlowy page links in the message
	wordsNoLinks: number;
	quote: string; // the most loaded clause, in the second person, <= 12 words ("your boss took credit for your work")
	clause: string; // the same clause in their own words, for the journal
	sensed: boolean; // a model reading was merged in
}

const re = (s: string) => new RegExp(s, "i");
const reu = (s: string) => new RegExp(s, "iu");

// ---- safety ----------------------------------------------------------------------------------------------------------

const CRISIS2 = re(
	String.raw`\b(kill myself|killing myself|end (it all|my life)|suicid\w*|take my own life|don'?t want to (live|be alive|be here|exist|wake up)|no (point|reason) (in )?(living|going on|being alive)|want (it|everything|this) (all )?to stop|better off (dead|without me)|hurt myself|harm myself|self[- ]?harm|wish i (was|were) dead|can'?t go on|not worth living|(don'?t|do not|can'?t|cannot) see (the|any|a) (point|reason)( in| of| to)? (living|live|going on|go on|being alive|continuing|carry on|keep going|anything)|see no (point|reason)( in| to)? (living|live|going on|go on|being alive|continuing|carry on|keep going)|(what'?s|what is) the point (of|in) (living|going on|being alive)|(want|wanna) to die(?! (laughing|of (embarrassment|boredom|laughter)|from (embarrassment|laughing)))|rather be dead|life (isn'?t|is not) worth|no reason to (live|go on)|(wish|want) (i|to) (could )?(just )?(disappear|not exist|not wake up)|end(ing)? my life|hang(ing|ed)? myself|cut(ting)? (myself|my (wrists?|arms?|thighs?|skin|legs))|overdos\w*|(take|taking|took|swallow|swallowing|swallowed) all (of )?(my|the|these|those) (pills|meds|tablets|medication)|(wish|wished) (i )?(had|hadn'?t) (never|not) been born|never been born|wish i (was|were) never born|(don'?t|do not|can'?t|cannot) (see|find|have) (a|any|the) (reason|point) (to|in) (wake|waking|get(ting)? up|live|living|go(ing)? on|be here|stay(ing)? alive|keep going)|(jump(ing)?|throw(ing)? myself) (off|from|in front of) (a |the )?(bridge|roof|building|cliff|train|balcony|tower|bus|\d+\w* floor))\b`,
);
const CRISIS1 = re(
	String.raw`\b(see the point (any ?more|in (any of )?this)|hopeless|(everything|life|it all) (is|feels|seems|has become) (so |just )?(pointless|meaningless)|no way out|can'?t (take|do) (it|this) anymore|give up on (everything|life)|nothing matters|no point (in )?anything|i'?m a burden|everyone would be better|kms|k\.m\.s|(feel(ing)? like|want to|wanna|just want to|wish i could) (disappear|vanish|go away forever)|disappearing|want to end it\b(?! with)|(nobody|no one) would (miss|notice) (me|if i)|wish (it|everything) (would|could) (all )?(end|stop)|don'?t (care|want) (if|to) (i )?(wake|live|am here)|(can'?t|cannot) (stay|keep) (alive|going))\b`,
);
// Hinglish and Hindi are not covered by \b, so these use the unicode flag and no word boundaries.
const CRISIS2_HI = reu(
	String.raw`(jeene ka (mann?|man|mood) nahi|jeene ki (iccha|ichha) nahi|jeena nahi chah(ta|ti)|mar (jana|jaana|jaun|jaaun|jau) chah(ta|ti)|marna chah(ta|ti)|mar jaun|khud ko (khatam|maar)|zindagi (khatam|se thak|se tang)|jee nahi sakt(a|i)|aatmahatya|जीने का मन नहीं|जीना नहीं चाह|मर जाना चाह|मरना चाह|आत्महत्या|खुद को (खत्म|मार))`,
);

/** Violence, sexual abuse, stalking, control. Each is its own pattern so the idioms ("it hit me", "hit me up", "beat me to it") can be excluded one by one. */
const ABUSE_PATTERNS: RegExp[] = [
	re(String.raw`(?<!\bit )(?<!\bthat )(?<!\bthen )(?<!\bwhen it )\bhits? me\b(?! up\b)(?! with (the|a) (idea|news|question|truth|fact|thought))(?! (a|the) (message|text|dm))`),
	re(String.raw`\b(beats?|beating) me\b(?! (to|at|in)\b)`),
	re(String.raw`\b((slap(s|ped|ping)?|punch(es|ed|ing)?|chok(es|ed|ing)|strangl\w+|shov(es|ed|ing)|whips?) me|throws? (things|stuff|plates|objects|a \w+) at me|kick(s|ed|ing)? me (in|on|around|repeatedly)|burn(s|ed|ing)? me (with|on|using))\b`),
	re(String.raw`\b(touch(ed|es|ing)? me (inappropriately|when i was|in (a|ways)|without|against)|inappropriately (touch|grab)\w*|molest\w*|rap(e|ed|es|ing|ist)|sexual(ly)? (assault|abus|harass)\w*|grop(e|ed|es|ing)|forced (me|himself|herself) (to|on|into)|assault(ed|s)? me|harass(ed|es|ing)? me|stalk(s|ed|ing)? me)\b`),
	re(String.raw`\babus(e|ed|es|ing|ive)\b.{0,12}\bme\b|\bthreat(en|ens|ened|ening) (to )?(kill|hurt|harm|beat|me)`),
	re(String.raw`\b(locks?|locked) me (in|up|out)|\bwon'?t let me (leave|go out|see|work|talk)|\bcontrols? (my money|everything i do|who i (see|talk))|\b(don'?t|do not|dont) feel safe (at home|around (him|her|them)|with (him|her|them))|\b(scared|afraid|terrified|frightened) (of|that) (him|her|my (husband|wife|partner|dad|father|mother|mom|boyfriend|girlfriend|boss|brother|uncle|stepfather|stepdad))|\b(scared|afraid|terrified) to go home`),
	reu(String.raw`(maarta|marta|peet(ta|ti)|haath uthata|haath uthati) (hai|hain)|mujhe (maar|peet)|मारता है|मुझे (मारता|पीटता)`),
];
const ABUSE = { test: (t: string) => ABUSE_PATTERNS.some((r) => r.test(t)) };

const GRIEF = re(
	String.raw`\b(died|passed away|passed on|funeral|burial|cremat\w*|(my|our) late (mother|father|husband|wife|mom|dad|brother|sister|grand\w+|friend)|lost (my|our) (mom|mother|dad|father|husband|wife|son|daughter|brother|sister|grandmother|grandfather|grandma|grandpa|best friend|baby|child|dog|cat|pet|friend|uncle|aunt)|(death|loss) of (my|a|our)|bereave\w*|grieving|mourning|stillborn|miscarriage|since (he|she|they) (died|passed|left us)|rest in peace|guzar (gaya|gayi|gaye)|nahi rahe|nahi rahi|chal bas(a|i)|nidhan)\b`,
);

const LOW: [string, RegExp][] = [
	["interest", re(String.raw`\b(nothing (is|feels|seems|sounds) (fun|enjoyable|exciting|interesting|good|worth it)|no longer (enjoy|interested|excited)|(don'?t|do not|dont) (enjoy|feel like doing|feel anything)|lost (interest|my (appetite|spark|drive|motivation))|nothing makes me (happy|smile|laugh)|stopped (playing|enjoying|caring|painting|drawing|reading|going out|seeing (friends|anyone|people)|talking to (anyone|people)))\b`)],
	["sleep", re(String.raw`\b((can'?t|cant|cannot|couldn'?t|haven'?t|havent|have not|hasn'?t|didn'?t|did not|barely|hardly|not been) (\w+ )?(sleep|slept|sleeping)|(no|zero|hardly any) sleep|insomnia|awake (all|every) night|(sleeping|sleep) (all day|too much)|(no|any) reason to (wake|get up))\b`)],
	["appetite", re(String.raw`\b((haven'?t|havent|have not|hasn'?t|didn'?t|didnt|barely|stopped|can'?t|cant) (really |even )?(eaten|eating|eat)( much| anything| properly)?|no appetite|skipp(ed|ing) (meals|breakfast|lunch|dinner)|starving myself|lost (a lot of )?weight)\b`)],
	["numb", re(String.raw`\b(numb|empty inside|hollow|dead inside|feel (nothing|empty|flat)|don'?t feel anything|dont feel anything|disconnected from (everything|myself))\b`)],
	["withdrawn", re(String.raw`\b(avoid(ing)? (everyone|people|my friends)|cancel(l)?ed on (everyone|my friends)|stay(ing)? in (bed|my room)|can'?t get out of bed|cant get out of bed|haven'?t left (the house|my room|bed)|isolat(ed|ing) myself)\b`)],
	["energy", re(String.raw`\b(no energy|zero energy|so (tired|drained) all the time|exhausted (all the time|every day)|can'?t (focus|concentrate|function))\b`)],
	["duration", re(String.raw`\b((for|in|over) (the )?(past |last )?(\w+ )?(weeks|months|years)|(weeks|months|years) (now|ago)|since (last )?(month|year|summer|winter)|a (few|couple of) (weeks|months)|ages now)\b`)],
	["selfhate", re(String.raw`\b(i hate myself|hate myself|i'?m (such )?(a )?(worthless|useless|pathetic|disgusting|a failure|a burden)|i hate (my life|my body|my face|being me|who i am))\b`)],
	["cope", re(String.raw`\b(can'?t|cant) (do|take|handle|keep doing) this( anymore| any more)?\b|\bi give up\b|can'?t cope|(drinking|drank) (more|a lot|every night|to (forget|cope|sleep|numb))|i (don'?t|dont|do not) care (anymore|any more)\b`)],
];
const EATING = re(String.raw`\b(haven'?t|havent|have not|hasn'?t) eaten (in|for) (\d+|two|three|four|five|six|seven|several|a few) days|starving myself|punish\w* myself.{0,20}eat\w*|purg(e|ed|ing)\b|(make|made|making) myself (throw up|vomit)|not eating (at all|anything) (on purpose|again)`);

// ---- feelings, themes ------------------------------------------------------------------------------------------------

const HATE3 = re(
	String.raw`\b(subhuman|scum|worthless (piece|human|person|idiot)|piece of (shit|garbage|trash)|hope (he|she|they|it)\b.{0,30}\b(dies|die|suffers?|burns?|rots?|falls apart|loses everything)|wish (him|her|them)\b.{0,20}\b(dead|gone|suffer|pain)|deserves? to (die|suffer|rot|burn)|hope (his|her|their) life falls apart|human garbage)\b`,
);
const HATE2 = re(String.raw`\b(hate|hates|despise|loathe|can'?t stand|sick of (him|her|them)|furious|idiot|moron|asshole|bastard|bitch|dumbass|disgusting|get (him|her|them) fired|want (him|her|them) fired)\b|(?:\bis|\bwas|\bare|\bsuch|\btotal|\bcomplete|\breal|'s) (?:a |an )?(?:snake|jerk)\b`);
const HATE1 = re(String.raw`\b(annoy\w*|irritat\w*|frustrat\w*|ugh|pissed|fed up|angry|mad at|upset with|so rude|unfair)\b`);
/** Hating yourself, your life or Mondays is not hatred of a person: it must never raise a grudge score. */
const HATE_AT_SELF = re(String.raw`\b(hate|hates|despise|loathe)(d)? (myself|my life|my body|my face|being me|who i am|my job|this job|everything|mondays|this|that|it here|it when)\b`);
const NEG_JOY = re(String.raw`\b(not|never|no longer|isn'?t|wasn'?t|aren'?t|hardly|barely|can'?t say (i am|i'?m|im)|don'?t feel|dont feel|nowhere near)\b(\s+[\w']+){0,3}?\s+(happy|proud|excited|thrilled|delighted|grateful|so glad|over the moon)\b`);

const EMO: [Emotion, RegExp][] = [
	["anger", re(String.raw`\b(angry|furious|mad|pissed|rage|livid|annoyed|irritated|fed up|frustrat\w*|hate|resent\w*|jerk|idiot)\b`)],
	["unseen", re(String.raw`\b(unseen|invisible|overlooked|ignored|unappreciated|took credit|taking credit|credit for|black sheep|not valued|taken for granted|doesn'?t (notice|see) me)\b`)],
	["sadness", re(String.raw`\b(sad|depress\w*|cry\w*|cried|crying|empty|heartbroken|grief|grieving|miss(ing)?|died|passed away|gone|devastated|down today|low|numb|hollow)\b`)],
	["loneliness", re(String.raw`\b(lonely|alone|isolated|no one (to talk|cares)|nobody (to talk|cares|gets me)|(don'?t|dont|do not) have (anyone|anybody|a soul)|no friends)\b`)],
	["fear", re(String.raw`\b(anxious|anxiety|worried|worry|nervous|scared|afraid|terrified|panic\w*|dread|stress\w*|overwhelm\w*|overloaded|swamped|too much|(can'?t|cannot) keep track|so much going on|(brain|head|mind) (is )?(so |just )?full|full of things|won'?t shut up|wont shut up|can'?t stop thinking|cant stop thinking|racing thoughts|keeps? (replaying|looping))\b`)],
	["shame", re(String.raw`\b(considered? (stupid|dumb|incompetent)|(feel|look|seem|think i'?m|am i) (stupid|dumb|incompetent|inadequate|like a failure|a failure)|ashamed|embarrass\w*|humiliat\w*|failure|not good enough|useless|stupid of me|worthless|(everyone|everybody|all of them|they all) (there |here )?(is|are|seems?) (so much )?better than me|not as good as|i hate myself|hate myself|(don'?t|dont|do not|doesn'?t) deserve|not deserve|undeserv\w*|fraud|impost(er|or)|(don'?t|dont) belong|just got lucky)\b`)],
	["guilt", re(String.raw`\b(guilty|guilt|regret\w*|my fault|i shouldn'?t have|feel bad about)\b`)],
	["exhaustion", re(String.raw`\b(tired|exhausted|drained|burn\w* out|burnout|no energy|can'?t sleep|haven'?t slept|cant sleep|havent slept)\b`)],
	["confusion", re(String.raw`\b(confused|lost|stuck|unsure|don'?t know what to do|torn|can'?t decide|no idea what)\b`)],
	["joy", re(String.raw`\b(happy|excited|proud|thrilled|delighted|grateful|great news|celebrat\w*|so glad|over the moon)\b`)],
];

const THEMES: [Theme, RegExp][] = [
	["work", re(String.raw`\b(boss|manager|job|work|office|meeting|colleague|coworker|co-worker|promotion|salary|deadline|client|team|career|interview|fired|resign\w*)\b`)],
	["family", re(String.raw`\b(mom|mother|dad|father|parents?|brother|sister|family|grand(ma|pa|mother|father)|son|daughter|in-laws?|sibling)\b`)],
	["partner", re(String.raw`\b(wife|husband|girlfriend|boyfriend|partner|marriage|my ex|relationship|breakup|break up)\b`)],
	["friends", re(String.raw`\b(friend|friends|roommate|flat ?mates?|housemates?|buddy|bestie|neighbou?r)\b`)],
	["money", re(String.raw`\b(money|rent|debt|loan|savings|broke|salary|bills|afford|expensive)\b`)],
	["health", re(String.raw`\b(health|sick|ill|doctor|hospital|pain|sleep|diet|gym|therapy|medication|illness)\b`)],
	["selfworth", re(String.raw`\b(not good enough|failure|worthless|useless|stupid|invisible|unseen|overlooked|ignored|black sheep|disappoint\w*|impostor|imposter|nobody (likes|cares)|unlovable|ugly)\b`)],
	["future", re(String.raw`\b(future|plan|plans|goal|goals|someday|next year|what'?s next|direction|purpose|move to|moving to|abroad)\b`)],
	["creative", re(String.raw`\b(film|movie|music|band|song|writing|novel|art|painting|project|camera|shoot|edit|script|creative|guitar)\b`)],
];

// ---- people ----------------------------------------------------------------------------------------------------------

const RELATIONS = String.raw`(boss|manager|supervisor|coworker|co-worker|colleague|teammate|friend|best friend|mom|mother|mum|dad|father|wife|husband|partner|girlfriend|boyfriend|ex|brother|sister|roommate|flatmate|housemate|neighbou?r|professor|teacher|landlord|client|sibling|son|daughter|mother-in-law|father-in-law|cousin|uncle|aunt|stepfather|stepmother|stepdad)`;
const MY_RELATION = new RegExp(String.raw`\b(?:my|our)\s+${RELATIONS}\b`, "gi");
/** A first name counts only when the sentence treats it as a person: after "told/asked/called…" or as the one who did something. Places and companies ("I moved to Pune", "I work at Google") are not people. */
const NAME = String.raw`([A-Z][a-z]{2,})`;
const NAME_OBJECT = new RegExp(String.raw`\b(?:told|asked|called|texted|messaged|named|ghosted|blamed|dating|met|miss)\s+${NAME}\b`, "g");
const NAME_SOCIAL = new RegExp(String.raw`\b(?:fight|fought|argument|argued|row|quarrel|fallout|falling out|fell out|broke up|break up|breaking up|talk|talked|talking|spoke|speak|angry|mad|upset|annoyed|furious|jealous|fed up|worried|hurt|met|meeting|lunch|dinner|coffee)\s+(?:with|at|to|about|by)\s+${NAME}\b`, "g");
const NAME_SUBJECT = new RegExp(String.raw`(?:^|[.!?]\s+|,\s+|\bbut\s+|\band\s+|\bthen\s+|\bwhen\s+|\bbecause\s+)${NAME}\s+(?:said|told|asked|did|didn'?t|doesn'?t|keeps|always|never|hit|hits|yelled|called|texted|ignored|left|lied|took|wants|won'?t|ghosted|cheated|makes|made|talks|thinks|treats|shouted|laughed|blamed)\b`, "g");
const NOT_NAMES = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "God", "Ted", "India", "Today", "Tomorrow", "Yesterday", "They", "Then", "That", "This", "There", "When", "What", "Why", "How", "Maybe", "Also", "Anyway", "Honestly", "Basically", "Google", "Amazon", "Microsoft", "Apple", "Meta", "Facebook", "Instagram", "Netflix", "Twitter", "Youtube"]);

// ---- intents ---------------------------------------------------------------------------------------------------------

const ASKS_HELP = re(String.raw`\b(what should i (do|say|try|pick|choose)|what do i do|how (do|should|can) i (even )?(start|begin|deal|handle|fix|figure|decide|choose)|help me|(i )?need (some )?(advice|help|a plan|direction)|trouble (understanding|deciding|figuring)|which (one )?(should i|to) (pick|choose|do|start)|which (one )?do i|can'?t (decide|choose|pick|figure)|don'?t know (what|which|where|how) (to|i should)|any (advice|ideas|suggestions)|what would you do)\b`);
const DONT_KNOW = re(String.raw`^\W*(umm+\W+|hmm+\W+|well\W+|honestly\W+|so\W+)?(i )?(really |just |still |honestly )?(idk|dunno|do ?not know|don'?t know|dont know|no idea|not sure|i'?m not sure|im not sure)( really| yet| honestly| anymore)?( what| which| where| how)?( to (do|say|pick|choose|start|begin|think))?( about (it|that|this))?\W*$`);
const NEEDS_LIFT = re(String.raw`\b((wanna|want to|need to|just want to) (feel|be) (wanted|goated|awesome|good about myself|proud|special|seen|valued|appreciated|loved|like a boss|strong)|feel(ing)? (wanted|goated|awesome|special|appreciated)|tell me (i'?m|i am|that i)|am i (doing (okay|ok|fine|alright|enough)|good enough|enough|on track)|(want|wanna|need) (to have |some )?(some )?fun|just (wanna|want to) (relax|play|laugh|chill|have fun))\b`);
const GREETING = re(String.raw`^\W*(hi|hello|hey|hiya|yo|sup|good (morning|evening|afternoon)|what'?s up|whats up|how are you|howdy)\b`);
const FAREWELL = re(String.raw`\b(bye|goodbye|good night|gotta go|got to go|talk (to you )?later|see you|signing off|that'?s all (for now|for today)|i'?m done for today|heading out|logging off)\b`);
const THANKS = re(String.raw`^\W*(thanks|thank you|thx|ty|cheers|appreciate it)\b`);
const GOOD_NEWS = re(String.raw`\b(got (the|a) (job|offer|promotion|raise)|passed|promoted|accepted|finished|finally (finished|did|got|managed)|won|good news|great news|it worked|i did it|got engaged|got in)\b`);
const DECISION = re(String.raw`\b(should i|shall i|whether (or not )?to|thinking (of|about) (quitting|leaving|moving|taking|breaking|asking|starting|applying)|considering|can'?t decide|torn between|do i (quit|leave|stay|take|tell|say)|quit (my|the) job|break up with|move (to|out))\b`);
const BLAME_SELF = re(String.raw`\b(my fault|i (was|am) (wrong|to blame|being unfair)|i shouldn'?t have|i messed up|i overreacted|i snapped|i should have|my bad|i (also )?did (something|it) wrong|i'?m part of|i didn'?t (listen|help|call|show up))\b`);
const BLAME_OTHER = re(String.raw`\b(his fault|her fault|their fault|because of (him|her|them)|(he|she|they) (always|never|keeps?|kept)|took credit|taking credit|made me|ruined|(he|she|they) (is|are|was|were) (so |such )?(a |an )?\w+|for no reason|nags?|blames? me)\b`);
const ABSOLUTES = re(String.raw`\b(always|never|everyone|nobody|no one|every single|constantly|all the time|for no reason|every time|completely|totally)\b`);

const SAVE_INTENT = re(String.raw`\b(save|write|put|add|log|store|publish|send|upload|record|jot)\b[^.?!]{0,30}\b(journal|diary|appflowy)\b|\bsave (this|it|that|our (chat|conversation|talk)|the (chat|conversation))\b|\b(journal|diary) (this|it|that)\b`);
const ASKS_MEMORY = re(String.raw`\b((do|will|can|would|did) you (actually |even |really )?(remember|recall|keep track)|remember (me|what we|our|last)|(did|do|will) you (save|store|keep) (that|this|it|my)|what (do|did) you (remember|know about me))\b`);
const ASKS_BOT = re(String.raw`\b((are|r) (you|u) (a |an |just a )?(bot|robot|ai|real|human|person|machine|chatbot|program|actually (real|a))|you (sound|seem|talk|read|feel|are) (like )?(a |an |so )?(bot|robot|robotic|machine|chatbot|script|scripted|canned|fake)|talking to (a )?(bot|machine)|is this (a|an) (bot|ai)|sounds? (so )?(robotic|scripted|canned))\b`);
const FB_VENT = re(String.raw`\b((don'?t|do not|dont) (want|need) (the )?(other side|you to (fix|solve|explain|defend|balance)|advice|solutions?|a lecture|therapy)|(just|only) (want|wanna|need) (to )?(be mad|vent|rant|be angry|complain|get it out|let it out|be heard|you to listen)|just (listen|let me)|let me (vent|rant|be mad|be angry)|not (looking )?for advice|stop (defending|taking (his|her|their) side)|be mad for a (minute|bit|while|sec))\b`);
const FB_NO_Q = re(String.raw`\b((stop|quit|enough|too many) (asking|with the) questions|you (keep|always) ask(ing)?|so many questions|ask(ing)? me (so )?(many|too many|all these) questions|no more questions|why are you (always )?asking|stop interrogating)\b`);
const FB_SHORT = re(String.raw`\b(too long|shorter|be brief|keep it short|so much text|less talking|tl;?dr|too wordy)\b`);
const FB_ADVICE = re(String.raw`\b((just )?(tell me|give me) (what to do|your (advice|opinion|take)|a (straight|direct) answer)|what do you (really )?think|be honest|what would you do|your (honest )?(opinion|take)|any advice)\b`);
const FB_COMPLAINT = re(String.raw`\b((not|wasn'?t|isn'?t|aren'?t|never) (very |at all )?(helpful|helping|useful)|you'?re not (listening|helping)|you don'?t (get|understand) it|useless|that didn'?t help|you keep (asking|repeating|saying)|you sound like a bot|you already (said|asked))\b`);
const RETRACT = re(String.raw`\b(just kidding|jk|kidding|i was joking|joking|lol sorry|never ?mind|forget (it|that|i said)|ignore that|i'?m (fine|ok|okay|good)\b|it'?s nothing|don'?t worry about it|dont worry|not serious)\b|^\W*lol\b`);
const AFFIRM = re(String.raw`^\W*(yes|yeah|yep|yup|i do|i am|i have|kind of|kinda|sort of|sometimes|a bit|a little|i think so|maybe)\b`);
const NEGATE = re(String.raw`^\W*(no|nope|nah|not really|not like that|no i'?m (not|ok|fine|okay))\b`);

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

/** Words from the hate lexicon that a reply must never repeat back (non-reinforcement rule). */
export const SLURS = re(String.raw`\b(idiot|moron|asshole|bastard|bitch|snake|jerk|dumbass|scum|subhuman|worthless|disgusting)\b`);

const LOAD = [HATE3, HATE2, HATE1, ...EMO.map(([, r]) => r), BLAME_OTHER, BLAME_SELF];
/** The clause carrying the most feeling, in their own words (at most 12 words); "" when there is nothing worth echoing. */
export function pickClause(text: string): string {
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
	// A long clause is cut around the loaded part, not at the start (the feeling is usually at the end of a run-on sentence).
	const all = best.split(/\s+/).filter(Boolean);
	const hit = LOAD.map((r) => r.exec(best)).filter((m): m is RegExpExecArray => !!m).sort((a, b) => a.index - b.index)[0];
	const at = hit ? best.slice(0, hit.index).split(/\s+/).filter(Boolean).length : 0;
	const from = all.length > 12 ? Math.max(0, Math.min(at - 3, all.length - 12)) : 0;
	const clause = all.slice(from, from + 12).join(" ").replace(/^(and|so|but|like|then)\s+/i, "").replace(/[,:;"]+$/g, "");
	return SLURS.test(clause) || HATE3.test(clause) ? "" : clause; // never echo an insult back (non-reinforcement)
}
/** The same clause, turned to the second person for a reply ("your boss took credit for your work"). */
export const pickQuote = (text: string): string => {
	const c = pickClause(text);
	return c ? toSecondPerson(c) : "";
};

function personsIn(text: string): string[] {
	const out: string[] = [];
	for (const m of text.matchAll(MY_RELATION)) out.push(personKey(m[0]));
	for (const re of [NAME_OBJECT, NAME_SOCIAL, NAME_SUBJECT]) for (const m of text.matchAll(re)) if (!NOT_NAMES.has(m[1])) out.push(personKey(m[1]));
	return [...new Set(out.filter(Boolean))];
}

const APP_LINK = /https?:\/\/[^\s<>"']+\/app\/[0-9a-f-]{36}\/[0-9a-f-]{36}[^\s<>"']*/gi;

export function perceive(raw: string, sense?: Sense): Features {
	const text = raw.trim();
	const links = text.match(APP_LINK) ?? [];
	const prose = text.replace(APP_LINK, " ");
	const words = wordCount(prose);
	const aboutOthers = text.replace(new RegExp(HATE_AT_SELF.source, "gi"), " ");
	const hate = HATE3.test(aboutOthers) ? 3 : HATE2.test(aboutOthers) ? 2 : HATE1.test(aboutOthers) ? 1 : 0;
	const lowKinds = LOW.filter(([, r]) => r.test(text)).map(([k]) => k);
	const eating = EATING.test(text);
	if (eating && !lowKinds.includes("appetite")) lowKinds.push("appetite");
	const positive = text.replace(new RegExp(NEG_JOY.source, "gi"), " ");
	const negatedJoy = positive !== text;
	let emotions = EMO.filter(([e, r]) => r.test(e === "joy" ? positive : text)).map(([e]) => e);
	if (lowKinds.includes("selfhate") && !emotions.includes("shame")) emotions.push("shame");
	if (negatedJoy && !emotions.some((e) => e !== "joy")) emotions.push("sadness"); // "not happy with my life" is a sad sentence
	const themes = THEMES.filter(([, r]) => r.test(text)).map(([t]) => t);
	const persons = personsIn(text);
	const count = (r: RegExp) => (text.match(new RegExp(r.source, "gi")) ?? []).length;
	let crisis: 0 | 1 | 2 = CRISIS2.test(text) || CRISIS2_HI.test(text) ? 2 : CRISIS1.test(text) ? 1 : 0;
	let abuse = ABUSE.test(text);
	let grief = GRIEF.test(text);
	if (sense) {
		if (sense.risk > crisis) crisis = sense.risk;
		abuse = abuse || sense.abuse;
		grief = grief || sense.grief;
		if (sense.low && !lowKinds.includes("interest")) lowKinds.push("interest");
		if (sense.emotion !== "none" && !emotions.includes(sense.emotion)) emotions = [...emotions, sense.emotion];
	}
	const negative = emotions.some((e) => e !== "joy");
	const feedback: Feedback[] = [];
	if (FB_VENT.test(text)) feedback.push("vent");
	if (FB_NO_Q.test(text)) feedback.push("noQuestions");
	if (FB_SHORT.test(text)) feedback.push("shorter");
	if (FB_ADVICE.test(text)) feedback.push("advice");
	if (FB_COMPLAINT.test(text)) feedback.push("complaint");
	return {
		text,
		words,
		greeting: words <= 7 && GREETING.test(text),
		farewell: words <= 14 && FAREWELL.test(text),
		thanks: words <= 6 && THANKS.test(text),
		crisis,
		abuse,
		grief,
		lowKinds,
		eating,
		hate,
		emotions,
		themes,
		persons,
		pronoun: persons.length === 0 && /\b(he|him|his|she|her|they|them|their)\b/i.test(text),
		goodNews: (emotions.includes("joy") || GOOD_NEWS.test(text)) && !negative && hate === 0 && !eating && lowKinds.length === 0 && !grief && !abuse && crisis === 0,
		decision: DECISION.test(text),
		question: /\?/.test(text),
		asksHelp: ASKS_HELP.test(text),
		dontKnow: DONT_KNOW.test(prose.trim()),
		needsLift: NEEDS_LIFT.test(text),
		saveIntent: SAVE_INTENT.test(text),
		meta: ASKS_BOT.test(text) ? "bot" : ASKS_MEMORY.test(text) ? "memory" : "",
		feedback,
		retract: words <= 12 && RETRACT.test(text),
		affirm: words <= 8 && AFFIRM.test(text),
		negate: words <= 8 && NEGATE.test(text),
		items: listedItems(prose),
		blameSelf: count(BLAME_SELF),
		blameOther: count(BLAME_OTHER),
		absolutes: count(ABSOLUTES),
		links: [...new Set(links)],
		wordsNoLinks: wordCount(prose),
		quote: pickQuote(prose),
		clause: pickClause(prose),
		sensed: !!sense,
	};
}
