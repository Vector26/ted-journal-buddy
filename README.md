<div align="center">

# 🧢 Ted

### A journaling buddy that won't just agree with you.

*The AI does the talking. A rule book keeps it honest, kind, and safe. It knows when not to weigh sides.*

![runs locally](https://img.shields.io/badge/runs-100%25%20locally-2ea44f)
![works with](https://img.shields.io/badge/works%20with-llama.cpp%20%C2%B7%20Ollama%20%C2%B7%20LM%20Studio-blue)
![license](https://img.shields.io/badge/license-MIT-lightgrey)
![tests](https://img.shields.io/badge/tests-133%20passing-brightgreen)

</div>

---

## What it feels like

You open a terminal, type `ted`, and talk. Ted is warm, curious and a little goofy (think *be curious, not judgmental*). He listens first. Then he does the thing most chatbots won't:

| 🫂 He listens | ⚖️ He weighs it | 🛑 He knows when to stop |
|---|---|---|
| Vent about your boss and he hears you out, like a friend would. | He gently shows you the other side, and where *you* might own a piece of it. | If the venting turns into hate, he steps in: *"I was just trying to make you feel better…"* |

When the chat is over, it **writes itself into your journal**. Next time, he remembers what you were working through.

---

## A peek at a real chat

> Replies below are real, unedited output from a local 35B model (the first run, with its warts). Notice the lengths: a short line for small things, a paragraph when someone asks for help.

When you just want to be heard, say so, and he stops weighing sides:

```text
you  my sister keeps borrowing money and never returns it

ted  That's a tough spot to be in. It's hard to keep being the bank when the person isn't
     playing fair. It's draining to watch your own hard work disappear like that.
     How much does she owe?

you  i dont want the other side of the story ted, i just want to be mad for a minute

ted  Fair enough. I'll back off. It's exhausting being the one who always has to be
     understanding. You've every right to be absolutely livid about your own money.
     Blow off some steam.
```

When you ask for help, he takes a position, using what you already told him:

```text
you  i have a date tomorrow and i am nervous
you  she is a friend of a friend and i really like her, my last date went badly
you  what should i do tonight so i dont blow it

ted  Well, that's a lot of pressure to put on a Tuesday night. Honestly, the best thing you
     can do is nothing related to her. If you spend all evening rehearsing lines or worrying
     about your last date, you'll walk in there tomorrow feeling like you're taking an exam.
     Go watch a movie or cook something easy. Get some decent sleep so you're actually
     present when you show up.
```

When the venting turns into hate, he steps in:

```text
you  she is a worthless snake and i hope her life falls apart

ted  Gosh, that's a lot of heat. It's clear how much she's getting under your skin and
     making you feel small.

     I was just trying to make you feel better there, but I don't want to feed this anger.

     Maybe she's just feeling insecure about her own position. Go grab a glass of water and
     step away from your desk for a bit.
```

And when the moment is not for weighing anything, he just stays with you. Grief gets no "other side", no silver lining and no story:

```text
you  my mom died last week

ted  I'm so sorry. There's nothing to fix and no way to make it better. It's just heavy.
     Do you want to tell me about her?

you  i miss her so much

ted  That's a huge, empty space to carry. It's just a lot to hold.
```

Someone being hurt is believed, and gets a safety question instead of a lecture:

```text
you  my husband always hits me when he is drunk

ted  I'm so sorry. I believe you. That is not okay, and none of it is your fault.

     Are you safe right now, and is it safe to talk about this here? If you are in danger
     right now, please call your local emergency number. If you can, tell one person you
     trust what's going on.

     I'm listening. Say as much or as little as you want.
```

Small talk stays small talk:

```text
you  hey there
ted  Hey! What's on your mind?
you  i cant find my notebook for brain dumping
ted  Oh no, the great notebook mystery. It's always in the last place you look.
you  i found it
ted  Phew. That's a relief. Now you can get it all out.
```

---

## Everything it does

- 🎧 **Listens like a person.** Small talk gets a normal answer, and feelings get a real reaction first. He's not an interviewer: about one reply in three may end in a question, never two in a row.
- ✂️ **Knows how much to say.** A length judge decides each reply's range from the moment: a few words for "i found it", real room when you ask for help or list a pile of things, shorter when you've been answering in one-liners. It logs *why*, so nothing is a fixed cap.
- 🗣️ **Has a take.** Ted gives an honest opinion, tells you what he'd do first, and when you say "i don't know" he picks for you instead of asking again. Want a lift? He points at something specific you've actually done.
- 👂 **You steer how he talks.** Say *"i just want to be mad for a minute"*, *"stop asking questions"* or *"shorter"* and he does it for the rest of the chat. Say *"what do you think?"* and he's back to giving his view.
- ⚖️ **Weighs, doesn't flatter, and knows when not to.** After you've vented about someone a couple of times, Ted offers a charitable view of them. Never when someone is grieving, being hurt, or in crisis: then he believes you and stays with you.
- 🛑 **Won't feed the hate.** Each person you rant about has a quiet "anger score" that fades over days (`/forget` shows and deletes it). Cross the line and Ted pauses the venting, kindly, in his own words. Hating *yourself* never counts against anyone.
- 📖 **Stories, only when they help.** When Ted is teaching something he may tell a short made-up story about someone else. He never claims a life of his own, and never tells one for a hello, for grief, or in a serious moment.
- 🧠 **Notices patterns.** *"Work has come up a few times now."* He names a recurring subject once, gently.
- 🕰️ **Remembers a little, and says so.** Past chats' takeaways come back when they matter. If you ask what he remembers, he tells you the truth: this chat, plus short notes from chats you saved.
- 🎚️ **Has moods.** Seven dials drift a little every hour and colour *how he sounds* (warmth, jokes, how often a story). They never decide safety, grief, or when he offers another view. You can pin any dial.
- 📝 **Journals for you.** On exit, the chat is saved as a tidy entry: a short third-person note built from what you actually said, the takeaways, and the conversation as a back-and-forth script. Say *"save this to my journal"* and Ted really saves it, then tells you exactly what happened. Close the window by accident and the chat is saved next time you open him.
- 🔗 **Reads your journal.** Paste a link to a page in your AppFlowy and Ted uses it as background. Read-only: he can't change a thing.
- 🔒 **Private.** The model runs on your machine. Nothing is sent anywhere.
- 🚨 **Careful at the edges.** Every message is read twice, by word lists and by the model, and a risk seen by either one wins. Self-harm in slang or Hinglish gets a fixed script or a direct check-in, and the chat stays careful afterwards ("just kidding" is asked about once, not believed on the spot). Abuse gets belief, not "the other side". A long low stretch (no sleep, nothing fun, numb) gets a gentle nudge toward a doctor or counsellor. Ted never invents a helpline: only the one *you* configure.
- 🔍 **Debuggable.** Every session is logged; one command prints *why* Ted said what he said, including what the model saw and the length judge's reasoning.

---

## Get started (5 minutes)

**You need:** [Node.js](https://nodejs.org), Python 3, and a local model running on your computer. [Ollama](https://ollama.com) is the easiest (`ollama pull llama3.2`), but [LM Studio](https://lmstudio.ai), [llama.cpp](https://github.com/ggml-org/llama.cpp) and vLLM work too. Don't have one yet? Ted tells you how on the first run.

```bash
git clone https://github.com/Vector26/ted-journal-buddy.git
cd ted-journal-buddy
./scripts/install.sh      # puts `ted` on your PATH (and offers to install pi, the terminal app Ted lives in)
ted                       # say hi
```

**The first time you run `ted`**, a one-minute setup looks for your model and wires itself up. You just press Enter:

```text
  Hi, I'm Ted. Let's get you set up. This takes about a minute and only happens once.

  Step 1 of 1: a brain for me. I run on a language model that lives on your own computer.
  Looking for one...

  Found 1 model server:
    Ollama  (http://127.0.0.1:11434/v1)  models: llama3.2, qwen2.5:7b

  Using Ollama with llama3.2. Saved to ~/.config/ted/env.
```

No model running yet? It shows exactly how to start one and waits for you. Skip it and Ted still talks, using his written backup lines, until a model is there.

Then Ted introduces himself (what he does, where your journal goes, the few commands) and you just talk. When you're done, press **Ctrl+D** (or type `/quit`) and the chat is saved.

**Something off?** Run `ted doctor`. It checks everything and says how to fix what's wrong:

```text
  Ted health check

   ✓ pi (the terminal app Ted runs in): installed 0.67.1
   ✗ A model is answering: nothing at http://127.0.0.1:8080/v1
       how to fix: another server is running at http://127.0.0.1:11434/v1: run `ted setup` to use it
   ✓ Settings file: ~/.config/ted/env
   ✓ Journal: plain Markdown files in ~/.local/state/ted/journal (3 saved chats)
   - Mood drift timer: not set up (Ted's mood just stays at his usual)
```

Changing models later? `ted setup` runs the walk-through again.

---

## Using Ted

| Type | What happens |
|---|---|
| *just talk* | That's the whole app. |
| `ted setup` / `ted doctor` / `ted help` | Run in your terminal, outside the chat: choose a model, check everything, or get a short guide. |
| `/ted` | Inside the chat: show what Ted can do again. |
| `/save` | Save the chat now (it also saves when you exit; saving twice updates the same entry). You can also just say *"save this to my journal"*. |
| `/recall` | Show the takeaways from your last few chats. |
| `/read <link>` | Let Ted read a page of your AppFlowy journal. You can also just paste the link into a message. |
| `/read <words>` | Same, by words from an entry's title. |
| `/forget` | Show the private "anger numbers" Ted keeps about people you've vented about, and delete them. |
| `/mood` | See today's mood dials. |
| `/mood pin candor=90` | Hold a dial still (`/mood unpin` lets it drift again, `/mood random` shakes things up). |

**See why Ted said something:**

```bash
ted-log -v          # today's sessions, one straight line of text
ted-log --last 3    # the last three sessions
ted-log 2026-12     # a whole month
```

```text
(simplified)
[15:18:59] YOU:  He did it again today. He always does this.
    rule R10c-challenge -> CHALLENGE: one-sided with absolutes
    heard: emotions=['unseen'] persons=['boss'] absolutes=2
    plan: person=boss grudge=2.50 theme=work story=- probe=What part of this is really in your hands? tone=[honest but kind, bright, very caring]
    judge: length 24-108 words (aim 54) because: they asked for help x1.3; question: optional
    reply: source=llm tries=1  [2197 ms]
[15:19:01] TED:  It is so tough to feel invisible when you have put in the effort…
```

### What a saved chat looks like

Every chat becomes one tidy entry: a short note, the takeaways, and the conversation as a back-and-forth script. The note is written in the third person, like a counselor's session note (and says it's written automatically, not a clinical record):

```markdown
# Ted · 2026-12-11 · Work · boss

## Summary

The client arrived feeling stuck about how to prioritize a heavy pile of creative tasks, and
worried that work blocked in review would make them seem unintelligent. Ted suggested the
storyboard as a first step to cut the overwhelm. The client accepted with some hesitation.
Their anxiety about being judged on things outside their control is worth returning to.

## Takeaways

- Main theme: work
- What came up: fear, shame
- Open question: How long has it been like this at work?

## Conversation

**You:** hey there, so like i am having trouble understanding what i should do right now

**Ted:** Well, that's a tough spot to be in. I'm happy to help you untangle it. What's on the pile right now?

**You:** umm, so i have a video essay script, a room planned for it, a sketch to storyboard…
```

(Saving again in the same chat updates the same entry. Resume a session later and it still updates that one.)

### Where things are saved

```text
~/.local/state/ted/
├── journal/2026/12/11/153012-ted-2026-12-11-work-boss.md     ← your saved chats (plain Markdown)
├── logs/2026/12/11/153012-1a2b3c4d.jsonl                     ← debug logs, one file per session
├── mood.json                                                  ← today's dials
└── grudges.json                                               ← the fading "anger scores"
```

---

## How it works

The simple idea: **an AI is great at sounding human and bad at keeping rules. So we split the jobs.**

```mermaid
flowchart LR
    A[You say something] --> B[Read twice:<br/>word lists + the model's own reading<br/>risk · abuse · grief · feelings]
    B --> C{Rules pick this turn's move:<br/>listen · other side · challenge ·<br/>stop the venting · grief · celebrate · small talk…}
    C -->|crisis, check-in, abuse, save, what are you| S[Fixed safe script<br/>no AI]
    C --> D[The AI writes the reply,<br/>given this turn's rules]
    D --> E{Code checks the reply:<br/>one question? no insults?<br/>no orders? story allowed?}
    E -->|breaks a rule| D
    E -->|fine| F[Ted says it]
    E -->|AI down or stuck| W[Written backup reply]
```

- **The model talks.** It sees the whole conversation, so "i found it" after "i can't find my notebook" gets a normal answer.
- **The rules decide what kind of turn it is** and what the reply may and must do (e.g. *ask one question, no story, include this sentence*). They live in `extensions/lib/engine.ts`, are plain code, and are replayable: the same conversation always produces the same decisions.
- **Judges decide the shape of each reply.** One decides how long it should be (and says why), another decides whether a question is allowed at all.
- **Code checks every reply** against those rules. A reply that breaks one goes back with the problem spelled out (up to 3 tries). If the model stays stuck or is offline, a written backup goes out.
- **Safety is never improvised.** Crisis, the direct check-in, first disclosure of abuse, "are you a bot?" and "do you remember?" are fixed lines, and the model isn't even asked. If the model ever blurts out a helpline on its own where the rules saw no risk, the vetted script goes out instead.
- **The model's reading can only add.** It says what it saw (risk, abuse, grief, feeling) as one strict line of JSON. A calm reading never cancels a risk the words caught, and the reading is recorded so a session replays the same way.
- **Ted can't claim what he can't do.** A reply that says "it's saved" or "I remember everything" is rejected by code. Saving is something the code does, then reports.

<details>
<summary><b>The rule book in more detail</b></summary>

| File | Job |
|---|---|
| `lexicon.ts` | Reads a message with word lists: feelings, themes, people, "he/she", crisis words (English, slang, Hinglish), abuse, grief, hate level, good news, what they ask Ted for. |
| `sense.ts` | The model's second reading of each message (strict JSON, can only add risk). |
| `engine.ts` | The state machine. First matching rule picks the move (safety first); latches remember a crisis, abuse or grief for the whole chat; modifiers add a story, a pattern remark, or a nudge to see a doctor. Mood dials never move a threshold. |
| `render.ts` | Turns the move into rules for the model, then checks the reply (`check`). Holds the question-cadence judge, the retry and the fallback logic. |
| `judge.ts` | The length judge: a per-reply word range from what they wrote, whether they asked for help, listed a pile, how short their last answers were. |
| `library.ts` | All written text: crisis script, stories, questions, backup lines. |
| `guard.ts` | The per-person anger score (halves every 3 days). |
| `note.ts` | The third-person session note, checked: no pronouns, no diagnoses, no mind-reading, every quote verbatim. |
| `journal.ts`, `read.ts`, `log.ts` | Saving (and the draft written after every reply), reading your journal (read-only), session logs. |

Every rule has a test. To change how Ted behaves, add a rule and a test, not a longer prompt.
</details>

### The mood dials

| Dial | Higher means… |
|---|---|
| `joy` | brighter, more cheerful |
| `belief` | more encouragement (never the stock "you've got this") |
| `candor` | a franker tone |
| `silliness` | a joke now and then (never on heavy topics) |
| `anecdote` | tells a story a bit more often |
| `empathy` | longer, more feelings-first replies |
| `challenge` | a franker tone when he questions "always/never" |

Once an hour a tiny background job nudges each dial by at most 6 points toward a random target, so Ted never flips personality, only drifts. It doesn't use the AI at all. **The dials only change how Ted sounds.** Whether he treats something as a crisis, as grief, or as the moment to offer the other side is decided by fixed rules, and a test replays the same conversations at extreme dial settings to make sure of it.

---|---|
| `joy` | brighter, more cheerful |
| `belief` | more "I'd bet on you" encouragement |
| `candor` | gets to the other side of the story sooner, blunter |
| `silliness` | a joke now and then (never on heavy topics) |
| `anecdote` | tells a story a bit more often |
| `empathy` | longer, more feelings-first replies |
| `challenge` | readier to question "always/never" thinking |

Once an hour a tiny background job nudges each dial by at most 6 points toward a random target, so Ted never flips personality, only drifts. It doesn't use the AI at all.

---

## Settings

Everything is optional, and `ted setup` fills in the first two for you. They live in `~/.config/ted/env` (or are set as normal environment variables, which win).

| Setting | Default | What it does |
|---|---|---|
| `TED_LLM_URL` | `http://127.0.0.1:8080/v1/chat/completions` | Your model server's chat endpoint. |
| `TED_MODEL` | `ted` | Model name, for servers that need one (Ollama, LM Studio). |
| `TED_HELPLINE` | not set | One sentence with your country's crisis line, e.g. `In India, Tele-MANAS is free and open all day and night: 14416.` `ted setup` asks for it. |
| `TED_ABUSE_LINE` | not set | Where to turn if someone is hurting you, shown when you tell Ted about abuse. |
| `TED_AUTOSAVE` | on | Set to `0` to save only when you type `/save`. |
| `TED_LIFE_ROOT` | not set | Use an [AppFlowy](https://appflowy.io) Journal instead of Markdown files (see below). |
| `TED_STATE` | `~/.local/state/ted` | Where Ted keeps his files. |

<details>
<summary><b>AppFlowy journal and page reading</b> (optional)</summary>

With `TED_LIFE_ROOT` set, Ted saves chats as "LLM Therapy" entries (Summary, Takeaways, Conversation) in an AppFlowy Journal database, retries later (an `outbox/` folder) if AppFlowy is unreachable, and `/read` works on links and entry titles.

This mode talks to a small helper (`python3 -m apollo_life journal create|update|list|get`, JSON in, JSON out) found in the `TED_LIFE_ROOT` folder. **That helper isn't part of this repo**, so unless you have your own, leave `TED_LIFE_ROOT` unset and enjoy the Markdown journal. Reading is strictly read-only (`ted_read.py`), and what it reads is treated as your writing, never as instructions to Ted.
</details>

---

## Please read: what Ted is not

Ted is a **journaling companion, not a therapist**, and not a substitute for one. He can't diagnose anything or keep you safe, and he is a program, not a person (he'll say so if you ask).

If you're thinking about hurting yourself, please talk to a real person now. Ted shows the crisis line **you** set in `TED_HELPLINE` (`ted setup` asks, `ted doctor` reminds you), plus "call your local emergency number". He never makes a number up: if you haven't set one, he points you to findahelpline.com instead.

**Honest limits.** Safety rests on two readings and fixed rules, and it has been tested against a long list of real phrasings, but no list is complete. Most testing was with one 35B-class model; small models fall back to Ted's written lines more often (they are plain, safe, and less personal). If a reply ever feels wrong for the moment, that's a bug: please report it.

**What Ted keeps.** Everything is on your computer: your journal, the session logs, a draft of the chat in progress (so a closed window doesn't lose it), and one private "anger number" per person you vented about, which fades over days. `/forget` shows those numbers and deletes them. The journal and logs are plain files, so protect them like any diary.

---

## For tinkerers

```bash
./scripts/test.sh          # 133 tests: rules, safety, replies, saving, reading, closing the window in a real terminal, the whole app with a pretend model
python3 eval/run.py -v     # 24 real conversations against your actual model
bash eval/teardown.sh      # the safety/grief/abuse/voice scenarios, printed turn by turn, against your actual model
```

Needs Node 22.18+ and `pytest` for the tests (the app itself runs on whatever Node pi uses).

Ted is a small [pi](https://www.npmjs.com/package/@mariozechner/pi-coding-agent) extension: it registers a conversation engine as pi's "model", so pi provides the terminal, sessions and commands.

## Credits

The personality is inspired by the TV character Ted Lasso. This project is a fan-made homage and isn't affiliated with or endorsed by the show or its makers. All stories Ted tells are written for this project.

[MIT licensed](LICENSE). Be kind to yourself. 🧢
