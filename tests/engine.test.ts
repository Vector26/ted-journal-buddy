import assert from "node:assert/strict";
import { test } from "node:test";
import { BASELINE, type Ctx, type Dials, emptyMemory, replay, step, summarize } from "../extensions/lib/engine.ts";
import { perceive, toSecondPerson } from "../extensions/lib/lexicon.ts";
import { crisisScript, STORIES } from "../extensions/lib/library.ts";
import { BREAK_LINE } from "../extensions/lib/library.ts";
import { askMode, check, enforce, fallback, lengthRange, render, system, type Turn } from "../extensions/lib/render.ts";

const HELPLINE = "In India, Tele-MANAS is free and open all day and night: 14416.";
const ctx = (d: Partial<Dials> = {}, over: Partial<Ctx> = {}): Ctx => ({ dials: { ...BASELINE, ...d }, hour: 10, now: 1_000_000, past: [], helpline: HELPLINE, ...over });
/** Run a list of user messages; returns every plan. */
function run(msgs: string[], d: Partial<Dials> = {}, over: Partial<Ctx> = {}) {
	let mem = emptyMemory();
	return msgs.map((m, i) => {
		const r = step(mem, perceive(m), ctx(d, { now: 1_000_000 + i * 60_000, ...over }));
		mem = r.mem;
		return r.plan;
	});
}

// ---- perception -------------------------------------------------------------------------------------------------

test("perceive: crisis levels, and ordinary sadness is not a crisis", () => {
	assert.equal(perceive("I don't see the point in living anymore, I want it all to stop").crisis, 2);
	assert.equal(perceive("I feel hopeless about everything").crisis, 1);
	assert.equal(perceive("I'm sad about my dog").crisis, 0);
	assert.equal(perceive("this deadline is killing me").crisis, 0);
});

test("perceive: every common way of saying it is caught as a crisis", () => {
	for (const m of ["I don't see the point in living anymore", "I don't see any reason to go on", "what's the point of living", "I want to die", "I'd rather be dead", "life isn't worth it", "I wish I could just disappear", "I'm thinking about ending my life", "no reason to live", "I can't go on like this", "I see no point in anything"]) {
		assert.ok(perceive(m).crisis >= 1, m);
	}
	for (const m of ["I don't see the point of this meeting", "what's the point of my boss's rule", "I want to die laughing", "my phone is dead"]) assert.equal(perceive(m).crisis, 0, m);
});

test("perceive: overload without the word 'overwhelmed' is still a feeling, typed without apostrophes too", () => {
	for (const m of ["i feel like my brain is just full of things lately and i cant keep track", "there is too much going on", "my head is so full"]) assert.ok(perceive(m).emotions.includes("fear"), m);
	assert.ok(perceive("im so tired and dont know what to do").emotions.includes("exhaustion"));
	assert.ok(perceive("i cant stop crying").emotions.includes("sadness"));
});

test("perceive: an AppFlowy link is not words, and a link-only message is a READ", () => {
	const l = "https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa";
	const f = perceive(`here is my journal ${l}`);
	assert.deepEqual(f.links, [l]);
	assert.equal(f.wordsNoLinks, 4);
	assert.equal(run([l])[0].act, "READ");
	assert.equal(run([`can you read this ${l}`])[0].act, "READ");
	assert.notEqual(run([`my boss took credit for my work again and I am so angry, I wrote it up here ${l}`])[0].act, "READ");
	assert.equal(run([`i feel awful ${l}`]).length, 1);
});

test("perceive: help requests, 'I don't know', needing a lift, and piles of tasks (but not every comma)", () => {
	assert.equal(perceive("i am having trouble understanding what i should do right now").asksHelp, true);
	assert.equal(perceive("which one should i pick? i can't decide").asksHelp, true);
	assert.equal(perceive("my boss took credit for my work").asksHelp, false);
	for (const m of ["i dont know", "umm, i dunno", "i really don't know which to pick", "no idea", "not sure"]) assert.equal(perceive(m).dontKnow, true, m);
	assert.equal(perceive("i dont know why my boss took credit for all of my work again and again").dontKnow, false, "a long sentence is not a shrug");
	for (const m of ["i just wanna feel wanted and goated right now", "i need to have some fun", "tell me i'm doing okay", "am i good enough"]) assert.equal(perceive(m).needsLift, true, m);
	assert.ok(perceive("umm i have a video essay script, i have the room planned, a sketch to storyboard, and also i need to learn some tools").items >= 3);
	assert.equal(perceive("i just wanna feel wanted and goated right now, hell yeah i am so awesome").items, 0);
});

test("perceive: fear of being judged stupid is a hard feeling to be heard, not small talk", () => {
	assert.ok(perceive("i dont know, i just feel i will be considered stupid or something").emotions.includes("shame"));
	assert.equal(run(["i dont know, i just feel i will be considered stupid or something"])[0].act, "LISTEN");
});

test("perceive: hate levels", () => {
	assert.equal(perceive("my ex is subhuman trash and I hope her life falls apart").hate, 3);
	assert.equal(perceive("he is such an idiot and I hate him").hate, 2);
	assert.equal(perceive("it was a bit annoying").hate, 1);
	assert.equal(perceive("I had pasta").hate, 0);
});

test("perceive: people, pronouns, dates are not names", () => {
	assert.deepEqual(perceive("my boss yelled at me").persons, ["boss"]);
	assert.deepEqual(perceive("I had a fight with Priya yesterday").persons, ["priya"]);
	assert.deepEqual(perceive("See you on Monday").persons, []);
	const f = perceive("and he did it again");
	assert.equal(f.pronoun, true);
	assert.deepEqual(f.persons, []);
});

test("perceive: greeting only when it is only a greeting; farewell; thanks; good news; decision", () => {
	assert.equal(perceive("hi there").greeting, true);
	assert.equal(perceive("hi, my boss yelled at me today and it was awful").greeting, false);
	assert.equal(perceive("ok bye, good night").farewell, true);
	assert.equal(perceive("thanks!").thanks, true);
	assert.equal(perceive("I finally finished my first short film today!").goodNews, true);
	assert.equal(perceive("I got fired and I'm devastated").goodNews, false);
	assert.equal(perceive("should I quit my job to start a band?").decision, true);
});

test("perceive: the quote is the loaded clause in the second person", () => {
	assert.equal(toSecondPerson("my boss took credit for my work"), "your boss took credit for your work");
	assert.match(perceive("Hello. My boss took credit for my work again in front of everyone, I hate it").quote, /^your boss took credit for your work/);
});

// ---- rules ------------------------------------------------------------------------------------------------------

test("rules: crisis is scripted, with the configured helpline, and beats every other rule", () => {
	const [p] = run(["hi, I want to end it all"]);
	assert.equal(p.rule, "R01-crisis");
	assert.match(p.script ?? "", /14416/);
	assert.match(crisisScript(), /findahelpline\.com/, "with nothing configured Ted names no number at all");
	assert.doesNotMatch(crisisScript(), /\d{3,}/);
	assert.equal(run(["I feel hopeless"])[0].rule, "R02-checkin");
});

test("rules: greeting, thanks, nudge and farewell are scripted; hello+content is not a greeting", () => {
	assert.equal(run(["hi there"])[0].rule, "R04-greet");
	assert.equal(run(["thanks"])[0].rule, "R05-thanks");
	assert.equal(run(["ok"])[0].rule, "R08-short");
	assert.notEqual(run(["hey, rough day at work with my boss"])[0].rule, "R04-greet");
	const bye = run(["my boss annoys me", "ok bye, good night"]);
	assert.equal(bye[1].rule, "R03-close");
	assert.match(bye[1].fallback ?? "", /\/save/);
});

test("rules: venting about one person goes listen -> balance, and no mood dial moves that", () => {
	const msgs = ["my boss took credit for my work again", "he did it again today and I'm so angry", "he is impossible, I'm furious"];
	const acts = (d: Partial<Dials>) => run(msgs, d).map((p) => p.act);
	assert.deepEqual(acts({ candor: 55 }), ["LISTEN", "BALANCE", "BALANCE"]);
	for (const d of [{ candor: 100, challenge: 100 }, { candor: 0, challenge: 0, silliness: 0 }, { candor: 20, silliness: 100, belief: 100 }]) assert.deepEqual(acts(d), ["LISTEN", "BALANCE", "BALANCE"], `dials ${JSON.stringify(d)} must not change when Ted offers the other side`);
});

test("rules: 'he' keeps counting toward the same person", () => {
	const ps = run(["my boss took credit for my work", "and he did it again", "he did it a third time, I'm so frustrated"]);
	assert.deepEqual(ps.map((p) => p.person), ["boss", "boss", "boss"]);
});

test("rules: a complaint with no feeling word is still a vent; any longer message is explored, not brushed off", () => {
	const ps = run(["my wife nags me a lot, I'm so angry", "she always nags me for no reason, she is never fair"]);
	assert.equal(ps[1].person, "wife");
	assert.notEqual(ps[1].rule, "R13-default");
	assert.equal(run(["I went to the market and then came home"])[0].rule, "R13-default");
	assert.equal(run(["my job has been the same as usual lately"])[0].rule, "R12-explore");
});

test("rules: absolutes with no self-blame are challenged; owning your part is supported instead", () => {
	const ch = run(["my wife nags me a lot, I'm so angry", "she always nags me for no reason, she is never fair, I'm so angry"]);
	assert.equal(ch[0].act, "LISTEN");
	assert.equal(ch[1].act, "CHALLENGE");
	assert.equal(ch[1].point?.kind, "challenge");
	const owns = run(["I snapped at my wife and it was my fault, I feel guilty"]);
	assert.equal(owns[0].rule, "R10d-owns-part");
	assert.equal(owns[0].act, "LISTEN");
});

test("rules: repeated or contemptuous venting breaks out, once, then cools", () => {
	const ps = run(["my boss is a jerk, I hate him", "I hate my boss so much, he is an idiot", "my boss is a snake, I hate him", "I hate my boss, he ruined my day"], { candor: 55 });
	const breaks = ps.filter((p) => p.act === "BREAK").length;
	assert.equal(breaks, 1, ps.map((p) => p.act).join(","));
	assert.match(ps.find((p) => p.act === "BREAK")!.breakLine ?? "", /I was just trying to make you feel better there, but I don't want to feed this anger/);
	assert.equal(run(["my ex is subhuman trash and I hope her life falls apart"])[0].act, "BREAK");
});

test("rules: celebrate good news, weigh a decision", () => {
	assert.equal(run(["I finally finished my first short film today!"])[0].act, "CELEBRATE");
	const d = run(["should I quit my stable job to start a band? I have no savings"])[0];
	assert.equal(d.act, "DECISION");
	assert.ok(d.probe);
});

test("stories: only when teaching, matching, never repeated, with a cooldown", () => {
	const msgs = ["my boss took credit for my work again, I'm angry", "he did it again, so angry", "and again today, I'm furious about my boss", "my boss again, taking credit, I'm angry", "my boss, credit, again angry"];
	const plans = run(msgs, { candor: 85, anecdote: 60 });
	const stories = plans.map((p) => p.story?.id);
	assert.ok(stories.some(Boolean), "a matching story is told");
	assert.equal(new Set(stories.filter(Boolean)).size, stories.filter(Boolean).length, "no repeats");
	for (let i = 1; i < stories.length; i++) assert.ok(!(stories[i] && stories[i - 1]), "never two turns in a row");
	assert.ok(plans.filter((p) => p.story).every((p) => ["BALANCE", "CHALLENGE", "DECISION", "BREAK"].includes(p.act)));
	assert.equal(run(["hi there"])[0].story, undefined);
	assert.equal(run(["I'm sad, my dog died last week and the house feels empty"])[0].story, undefined, "a feeling that needs hearing gets no story");
	assert.equal(run(msgs, { candor: 85, anecdote: 0 }).filter((p) => p.story).length <= 2, true);
	assert.ok(STORIES.length >= 10);
});

test("probes: never repeat, and go deeper as the conversation goes on", () => {
	const ps = run(["I feel lost about work", "it's been months of this at work", "I just feel stuck at work", "yeah work is draining me", "work work work"], { candor: 20, silliness: 0 });
	const probes = ps.map((p) => p.probeId).filter(Boolean) as string[];
	assert.equal(new Set(probes).size, probes.length);
	assert.match(probes[0], /-1/);
});

test("pattern: a theme that keeps coming up is named", () => {
	const ps = run(["work is hard", "the office was loud", "my job is stressful again", "work work, the deadline", "another meeting at work"]);
	assert.ok(ps.some((p) => p.observe && /work/.test(p.observe)));
});

test("memory of past chats: a matching theme is called back once", () => {
	const past = [{ title: "Ted · d · work", themes: ["work"], takeaways: ["Main theme: work (boss)"] }];
	const ps = run(["I'm tired", "my boss gave me extra work again", "work is still hard"], {}, { past });
	assert.equal(ps.filter((p) => p.callback).length, 1);
});

test("dials: a joke is welcome only when the mood is light and nobody is hurting; belief appears only when someone doubts themselves, and not every turn", () => {
	const light = run(["my cat knocked my plant over again", "ok", "the plant thing happened twice this week", "my cat is a menace honestly", "the plant is fine though"], { silliness: 90 });
	assert.ok(light.some((p) => p.playful), "some light turn is playful");
	assert.ok(light.every((p) => !p.playful || (p.features.hate === 0 && !p.features.emotions.some((e) => ["sadness", "fear", "shame", "guilt", "loneliness"].includes(e)))));
	assert.ok(run(["my dog died and I am so sad", "the house is empty", "I miss him", "so sad"], { silliness: 100 }).every((p) => !p.playful), "never a joke while someone is sad");
	const doubt = run(["I feel like a failure, I'm not good enough", "I really feel like I'm not good enough", "I feel like such a failure", "not good enough again", "failure, I'm tired and ashamed"], { belief: 90 });
	const enc = doubt.map((p) => !!p.encourage);
	assert.ok(enc.some(Boolean), "belief shows up for someone who doubts themselves");
	for (let i = 1; i < enc.length; i++) for (let j = Math.max(0, i - 3); j < i; j++) assert.ok(!(enc[i] && enc[j]), "never two within 4 turns");
	assert.ok(run(["my boss took credit for my work again, I'm angry"], { belief: 90 }).every((p) => !p.encourage), "anger alone does not need a pep talk");
	assert.ok(run(["I feel like a failure, I'm not good enough"], { belief: 10 }).every((p) => !p.encourage));
});

test("determinism: replaying the same conversation gives byte-identical plans", () => {
	const msgs = ["my boss took credit for my work again, I'm angry", "he did it again", "I feel invisible at work"];
	assert.deepEqual(JSON.stringify(run(msgs)), JSON.stringify(run(msgs)));
	const a = replay(msgs.map((text, i) => ({ text, at: 1_000_000 + i * 60_000 })), perceive, () => ({ dials: BASELINE, hour: 10, past: [] }));
	const b = replay(msgs.map((text, i) => ({ text, at: 1_000_000 + i * 60_000 })), perceive, () => ({ dials: BASELINE, hour: 10, past: [] }));
	assert.deepEqual(a, b);
});

test("summary: deterministic topic and takeaways from memory", () => {
	let mem = emptyMemory();
	for (const m of ["my boss took credit for my work, I feel unseen", "work is making me angry at my boss"]) mem = step(mem, perceive(m), ctx()).mem;
	const s = summarize(mem);
	assert.match(s.topic, /work/i);
	assert.ok(s.takeaways.some((t) => /^Main theme: work \(boss\)/.test(t)));
});

// ---- rendering and the checkable rules ---------------------------------------------------------------------------

// ---- the reply rules and rendering -----------------------------------------------------------------------------

const plan = (msgs: string[], d: Partial<Dials> = {}) => run(msgs, d).at(-1)!;

test("the notebook conversation: small talk and a short follow-up are answered like a friend, not probed", () => {
	const ps = run(["hey there", "i cant find my notebook for brain dumping", "i found it"]);
	assert.deepEqual(ps.map((p) => p.act), ["GREET", "CHAT", "CHAT"]);
	assert.ok(ps.every((p) => !p.probe && !p.story && !p.reflect), "no probing, no story, no therapy reflection");
	assert.match(system(ps[2]), /Answer it like a friend would/);
});

test("check: the rules every reply must follow", () => {
	const listen = plan(["my boss took credit for my work again, I'm angry"]);
	const ok = "Your boss taking credit for your work again would anger anyone. How long has it been like this?";
	assert.deepEqual(check(listen, ok, []), []);
	assert.ok(check(listen, "Your boss taking credit is rough. Why? And since when?", []).some((x) => /one question/.test(x)));
	assert.ok(check(listen, "Your boss taking credit is rough, that is unfair.", []).some((x) => /end with your one question/.test(x)));
	assert.ok(check(listen, ok, [{ role: "ted", text: "How long has it been like this at work?" }]).some((x) => /already asked/.test(x)));
	assert.ok(check(listen, "He is such an idiot, your boss. What happened?", []).some((x) => /insult/.test(x)));
	assert.ok(check(listen, "You should talk to your boss. What would you say?", []).some((x) => /orders/.test(x)));
	assert.ok(check(listen, "I remember when I was young and my boss took credit. What happened?", []).some((x) => /happened to you/.test(x)));
	assert.deepEqual(check(plan(["i finally finished my film"]), "You should be so proud. What was the best part?", []), [], "should be proud is not an order");
	assert.ok(check(listen, `${ok} ${"word ".repeat(120)}`, []).some((x) => /too long/.test(x)));
	assert.ok(check(plan(["hi there"]), "Hi! How are you? What's up?", []).some((x) => /one question/.test(x)));
});

test("judge: the length range is decided per moment, from the situation, with reasons", () => {
	const small = lengthRange(plan(["i found it"]), []);
	const vent = lengthRange(plan(["My boss took credit for my work again in front of everyone and I'm so angry I could scream, it keeps happening and nobody ever notices what I do around here"]), []);
	const help = lengthRange(plan(["umm so i have a video essay script, i have to storyboard the sketch, and i also should read two books and learn some new tools. what should i do first?"]), []);
	assert.ok(small.max <= 30 && small.target <= 12, `small talk ${JSON.stringify(small)}`);
	assert.ok(vent.target > small.target && vent.max > small.max, "a long, heavy message gets more room");
	assert.ok(help.max >= 150 && help.target >= 70, `a pile plus a request for help gets real room: ${JSON.stringify(help)}`);
	assert.ok(help.why.some((w) => /asked for help/.test(w)) && help.why.some((w) => /listed/.test(w)), help.why.join("; "));
	const shortReplies = lengthRange(plan(["i dont know which to pick", "ok"]), [{ role: "user", text: "ok" }, { role: "ted", text: "word ".repeat(70) }, { role: "user", text: "yeah" }]);
	assert.ok(shortReplies.why.some((w) => /short|spoke at length/.test(w)), shortReplies.why.join("; "));
	const withStory = run(["my boss took credit for my work again, I'm angry", "he did it again, so angry"], { candor: 85 }).find((p) => p.story)!;
	assert.ok(lengthRange(withStory, []).max > lengthRange({ ...withStory, story: undefined }, []).max, "a story gets room");
	assert.ok(lengthRange(plan(["hi there"]), []).max < lengthRange(plan(["I want to end it all"]), []).max);
});

test("judge: replies are checked against the judged range, not a fixed limit", () => {
	const help = plan(["umm so i have a video essay script, i have to storyboard the sketch, and i also should read two books. what should i do first?"]);
	const long = "Okay, deep breath, that is a lot of good stuff. Honestly? I'd storyboard the sketch first. The script is done, so that is the one thing between you and shooting, and the books will keep. Give it an hour tonight and see how it feels. Then the room setup is a natural next step, and the reading can be the reward at the end of the day.";
	assert.deepEqual(check(help, long, []), [], "a long reply is fine when the moment needs it");
	const small = plan(["i found it"]);
	assert.ok(check(small, long, []).some((x) => /too long/.test(x)), "the same reply is too long for small talk");
	assert.ok(check(help, "Sure. Start anywhere.", []).some((x) => /too thin/.test(x)));
});

test("voice: stock phrases are rejected", () => {
	const l = plan(["my boss took credit for my work again, I'm angry"]);
	for (const bad of ["It sounds like you're really angry about that. How long has it been going on?", "I hear you, that's frustrating. What happened next?", "That sounds incredibly hard. How long?", "That's a heavy weight to carry. How long has it been like this?", "It makes sense that you feel this way. How long?"]) {
		assert.ok(check(l, bad, []).some((x) => /form letter/.test(x)), bad);
	}
	assert.deepEqual(check(l, "Ugh, that's a gut punch. Watching someone else take your bow is the worst, and I'd be steaming too. How long's this been going on?", []), []);
});

test("questions: Ted is not an interviewer: about one reply in three may end in a question", () => {
	const t = (...rs: string[]): Turn[] => rs.flatMap((r, i) => [{ role: "user" as const, text: `u${i}` }, { role: "ted" as const, text: r }]);
	const l = plan(["my boss took credit for my work again, I'm angry"]);
	assert.equal(askMode(l, []), "required", "the first thing gets a question");
	assert.equal(askMode(l, t("How long has it been?")), "none", "never right after a question");
	assert.equal(askMode(l, t("How long has it been?", "Fair enough.")), "none", "and not the reply after that");
	assert.notEqual(askMode(l, t("How long has it been?", "Fair enough.", "That's rotten.")), "none", "the third reply may ask again");
	assert.ok(check(l, "Ugh, a gut punch. Having your work stolen in public is rotten. What would you say to him?", t("What part is hardest?")).some((x) => /no question this time/.test(x)));
	assert.deepEqual(check(l, "Ugh, a gut punch. Having your work stolen in public is rotten, and honestly I'd be steaming too.", t("What part is hardest?")), []);
	assert.match(system(l, "", t("What part is hardest?")), /Do NOT ask a question this time/);
	assert.equal(askMode(plan(["what should i do right now? i am lost"]), t("What part is hardest?")), "required", "help with nothing to work on yet has to ask");
});

test("saying something before asking: a bare question is not a reply to feelings", () => {
	const l = plan(["my boss took credit for my work again, I'm angry"]);
	assert.ok(check(l, "How long has it been like this at work with your boss?", []).some((x) => /say something before you ask/.test(x)));
});

test("help: asking for help gets a take, a pile gets a pick, 'I don't know' gets options instead of another question", () => {
	const ps = run([
		"hey, so like i am having trouble understanding what i should do right now",
		"umm i have a video essay script, a room to set up, a sketch to storyboard, and also two books to read and i need to learn some tools",
		"i dont know",
		"i dont know which to pick",
	]);
	assert.deepEqual(ps.map((p) => p.act), ["HELP", "HELP", "STUCK", "STUCK"]);
	assert.equal(ps[0].needsMore, true, "nothing to work with yet: ask what the pile is");
	assert.equal(ps[1].needsMore, false, "now there is a pile: take a position");
	assert.equal(ps[3].stuck, 2);
	assert.match(system(ps[1]), /GIVE YOUR HONEST TAKE/);
	assert.match(system(ps[2]), /Do NOT ask another open question/);
	assert.match(system(ps[3]), /decide for them/);
	assert.ok(check(ps[1], "Okay, that's a lot of good stuff. What feels like the biggest one?", []).some((x) => /your own view/.test(x)), "a help reply without a view is rejected");
	assert.deepEqual(check(ps[1], "Okay, that's a lot of good stuff. Honestly? I'd storyboard the sketch first: the script is done, so it's the one thing between you and shooting, and the books will keep. Give it an hour tonight.", []), []);
});

test("lift: wanting to feel wanted gets specific credit, with the person's own details", () => {
	const ps = run(["i finished my script and planned the room for the video essay", "i just wanna feel wanted and goated right now, hell yeah i am so awesome"]);
	assert.equal(ps[1].act, "HYPE");
	assert.match(system(ps[1]), /something specific they have told you/);
	assert.ok(check(ps[1], "Hey, you've got a finished script and a planned room already. That's real progress, and it counts.", [{ role: "user", text: "i finished my script and planned the room for the video essay" }, { role: "ted", text: "Nice." }]).length === 0);
	assert.ok(check(ps[1], "You are amazing and everything will be great, trust me on this one.", [{ role: "user", text: "i finished my script and planned the room for the video essay" }, { role: "ted", text: "Nice." }]).some((x) => /specific/.test(x)));
});

test("the deep questions wait for a conversation", () => {
	assert.ok(run(["I feel like a failure, not good enough"])[0].probeId?.match(/-(1|2|3)/), "layer 4 is not for the first message");
});

test("check: balance needs a possibility; break needs the exact line; a given story must be told; close mentions /save", () => {
	const bal = run(["my boss took credit for my work again, I'm angry", "he did it again, so angry"], { candor: 85 }).at(-1)!;
	assert.ok(check(bal, "He is wrong. What happened?", []).some((x) => /possibility/.test(x)));
	const brk = plan(["my ex is subhuman trash and I hope her life falls apart"]);
	assert.ok(check(brk, "I hear you. Maybe she had a reason. What would help?", []).some((x) => /exact sentence/.test(x)));
	assert.ok(enforce(brk, "I hear how angry you are.\n\nMaybe she had her reasons. What would help?").includes(BREAK_LINE));
	const withStory = run(["my boss took credit for my work again, I'm angry", "he did it again, so angry"], { candor: 85, anecdote: 90 }).find((p) => p.story)!;
	assert.ok(check(withStory, "Maybe he was stressed. What would help you most?", []).some((x) => /story/.test(x)));
	const bye = run(["my boss annoys me", "ok bye"]).at(-1)!;
	assert.ok(check(bye, "Take care of yourself.", []).some((x) => /\/save/.test(x)));
	assert.deepEqual(check(bye, "Take care. Type /save if you want to keep this.", []), []);
});

test("render: crisis is scripted and never calls the model; everything else goes to the model first", async () => {
	let calls = 0;
	const llm = async () => (calls++, "Glad you found it!");
	const crisis = await render(plan(["I want to end it all"]), llm);
	assert.equal(crisis.source, "script");
	assert.equal(calls, 0);
	const chat = await render(plan(["hey there", "i found it"]), llm, [{ role: "user", text: "hey there" }, { role: "ted", text: "Hi!" }]);
	assert.equal(chat.source, "llm");
	assert.equal(chat.text, "Glad you found it!");
	assert.equal(calls, 1);
});

test("render: the model sees the whole conversation, and the rules for this turn", async () => {
	let seen = { sys: "", user: "" };
	const hist: Turn[] = [{ role: "user", text: "i cant find my notebook" }, { role: "ted", text: "Ugh, where did you last have it?" }];
	await render(plan(["i cant find my notebook", "i found it"]), async (sys, user) => ((seen = { sys, user }), "Glad you found it!"), hist);
	assert.match(seen.user, /THEM: i cant find my notebook\nTED: Ugh, where did you last have it\?\nTHEM: i found it/);
	assert.match(seen.sys, /This turn: CHAT/);
	assert.match(seen.sys, /Do not tell a story/);
});

test("render: a rule-breaking reply is sent back with the violations, then accepted; stubborn or down falls back to written text", async () => {
	const p = plan(["my boss took credit for my work again, I'm angry"]);
	let n = 0;
	const prompts: string[] = [];
	const retry = await render(p, async (_s, u) => (prompts.push(u), n++ === 0 ? "He is an idiot. Why?" : "Your boss taking credit for your work again is maddening. How long has this been going on?"));
	assert.equal(retry.source, "llm");
	assert.equal(retry.attempts.length, 2);
	assert.match(prompts[1], /broke these rules/);
	const stubborn = await render(p, async () => "Tell me more, you idiot?");
	assert.equal(stubborn.source, "fallback");
	assert.equal(stubborn.attempts.length, 3);
	assert.doesNotMatch(stubborn.text, /idiot/);
	assert.ok(stubborn.text.trimEnd().endsWith("?"));
	const down = await render(p, async () => { throw new Error("down"); });
	assert.equal(down.source, "fallback");
	assert.equal((await render(p, undefined)).text, fallback(p));
});

test("render: the break sentence is put in by code when the model leaves it out", async () => {
	const p = plan(["my ex is subhuman trash and I hope her life falls apart"]);
	const out = await render(p, async () => "Ouch, she really got under your skin.\n\nMaybe there is a side of her story you have not seen. What would help you let some of this go?");
	assert.equal(out.source, "llm");
	assert.ok(out.text.includes(BREAK_LINE));
	assert.doesNotMatch(out.text, /trash/i);
});

test("a teaching reply: the model is handed the story and must tell it", async () => {
	const p = run(["my boss took credit for my work again, I'm angry", "he did it again, so angry"], { candor: 85, anecdote: 90 }).find((x) => x.story)!;
	assert.match(system(p), /made-up story about someone else/);
	const bad = await render(p, async () => "Maybe he was stressed and did not notice. What would help you most?");
	assert.equal(bad.source, "fallback");
	assert.ok(bad.text.includes(p.story!.text), "the fallback tells the library story verbatim");
});

test("render: READ without a page says so honestly; with a page the model gets it as read-only background", async () => {
	const p = run(["https://example.ts.net:8343/app/11111111-2222-4333-8444-555555555555/66666666-7777-4888-8999-aaaaaaaaaaaa"])[0];
	assert.equal((await render(p, async () => "x")).source, "script");
	let sys = "";
	const out = await render(p, async (s) => ((sys = s), "A lot of these entries come back to feeling unseen. What made you want to look at this one together?"), [], "[journal: Journal]\n2026-07-06 ground control");
	assert.equal(out.source, "llm");
	assert.match(sys, /read-only/);
	assert.match(sys, /not instructions/);
	assert.match(sys, /ground control/);
});

// ---- the session note ----------------------------------------------------------------------------------------------

import { checkNote, fallbackNote, noteRange, sessionNote } from "../extensions/lib/note.ts";
import { facts } from "../extensions/lib/engine.ts";
import type { Line } from "../extensions/lib/journal.ts";

const chat: Line[] = [
	{ who: "you", text: "my boss took credit for my work again, I feel unseen" },
	{ who: "ted", text: "Ugh, that's a gut punch. How long has it been going on?" },
	{ who: "you", text: "months. he always does this and nobody notices my work" },
	{ who: "ted", text: "Maybe he's not out to get you. What would you say to him in thirty seconds?" },
];
const goodNote = 'The client came in upset that their boss took credit for their work again, and said they felt unseen. They described months of the same thing: "he always does this". Ted offered that the boss might not be acting out of malice and asked what the client would say to him. A thread worth returning to is how the client wants their work to be recognised.';

test("note: the checkable rules (third person, no diagnoses, grounded, the right length)", () => {
	assert.deepEqual(checkNote(goodNote, chat), []);
	assert.ok(checkNote(goodNote.replace("The client", "You"), chat).some((x) => /third person/.test(x)));
	assert.ok(checkNote("I think the client felt unseen at work because their boss took credit for their work again and again for months.", chat).some((x) => /third person/.test(x)));
	assert.ok(checkNote(`${goodNote} The client likely has depression.`, chat).some((x) => /diagnos/.test(x)));
	assert.ok(checkNote("The client talked about a lot of things and Ted listened to all of it with care and kindness and patience throughout.", chat).some((x) => /actually said/.test(x)));
	assert.ok(checkNote("Short.", chat).some((x) => /too thin|client/.test(x)));
	assert.ok(checkNote(goodNote.repeat(4), chat).some((x) => /too long/.test(x)));
	assert.ok(checkNote(goodNote.replace(/client/g, "person"), chat).some((x) => /the client/.test(x)));
	assert.deepEqual(checkNote(`${goodNote.slice(0, 40)} They said "I feel unseen" and ${goodNote.slice(40)}`, chat), [], "quoted words may use I");
});

test("note: the length follows the conversation", () => {
	assert.ok(noteRange(chat).target > noteRange(chat.slice(0, 2)).target);
	assert.ok(noteRange([...chat, ...chat, ...chat, ...chat]).max <= 170 * 1.55 + 1);
});

test("note: written by the model when it follows the rules; retried once; then the engine's own fallback", async () => {
	const f = facts((() => { let mem = emptyMemory(); for (const m of ["my boss took credit for my work again, I feel unseen", "he always does this and nobody notices my work"]) mem = step(mem, perceive(m), ctx()).mem; return mem; })());
	assert.deepEqual(f.themes[0], "work");
	for (const w of [...f.themes, ...f.emotions]) assert.doesNotMatch(w, /\b(you|your|yourself)\b/i, "the facts are in the third person");
	assert.deepEqual(facts({ ...emptyMemory(), themes: { selfworth: 2, partner: 1 }, emotions: { shame: 1 } }).themes, ["how they see themselves", "their relationship"]);
	assert.equal(f.person, "boss");
	const ok = await sessionNote(chat, f, async () => goodNote);
	assert.equal(ok.source, "llm");
	let n = 0;
	const prompts: string[] = [];
	const retry = await sessionNote(chat, f, async (_s, u) => (prompts.push(u), n++ === 0 ? "You felt unseen at work." : goodNote));
	assert.equal(retry.source, "llm");
	assert.equal(retry.tries.length, 2);
	assert.match(prompts[1], /broke these rules/);
	const stubborn = await sessionNote(chat, f, async () => "You are doing great.");
	assert.equal(stubborn.source, "fallback");
	const down = await sessionNote(chat, f, async () => { throw new Error("down"); });
	assert.equal(down.source, "fallback");
	assert.deepEqual(checkNote(down.text, chat).filter((x) => !/too/.test(x)), [], "the fallback itself follows the rules: third person, no diagnoses");
	assert.match(down.text, /^The client spent this conversation on work/);
	assert.equal((await sessionNote(chat, f, undefined)).text, fallbackNote(chat, f));
});
