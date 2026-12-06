# Pitch script: StanLead at HackAI 3.0

Rebuilt on the real demo run (Sun Dec 6) and matched to the final deck (`deck/src/slides/index.ts`): **14 slides, all in the main flow, no backups**, with the live demo between slides 7 and 8. Submission is **Sun Dec 6, 4 PM**. **In the judging room, use the [4:00 room path](#400-room-path) (3:43).** The full script runs **about 17:30**; its short version runs **about 7:20** (see [Timing](#timing)). The judge's Text StanLead replies land during the last slides and the questions.

**Two worlds, kept apart.** The slides use only the fictional example (Kay → Jordan → Maya at Glow Recipe). Every example slide says "Example · names are illustrative" on screen. The live demo uses one real run: our teammate Kenny's. Never mix the two in one sentence.

## Before you rehearse

Fill in every `[BRACKET]`. Each one needs a person.

| Bracket | What it needs | Where |
|---|---|---|
| `[HOST]` | the hosted URL | Setup |
| `[STANLEAD TEXT ADDRESS]` | the StanLead number (or Apple ID email), written on a card | Setup, slide 9 handover |
| `[REPLY]` | a real reply from a target by Sun 2 PM. If none, say nothing about a reply | demo, Path Card beat |
| `[REAL IMESSAGE TIME]` | Text StanLead over real iMessage, only if the BlueBubbles smoke test passed | Numbers |
| `[SPEAKER 1]`, `[SPEAKER 2]` | who talks and who drives | Full script |
| `[N more tried, M recognised someone]` | a measured tally of real users | Numbers |
| `[BACKUP-CREATOR]` | only if a `backup-creator` run is pinned | Q&A (Demo notes) |
| `[CHECK]` / `[REHEARSE]` lines | things to confirm at rehearsal | Demo notes |

**Real names on the projector.** The demo run shows real people (the targets at Shopify and Nikolai, who vouched). Before projecting it, either show initials only, or get each named person's consent. If neither is possible, run the demo on `?mock=1` and say the names are illustrative. Out loud, never say a real person's full name or anything about their job history: use their role, or first name plus initial.

**Don't demo the experimental features.** LinkedIn sync and Smart Scout are experimental. Don't show them on stage, in the demo or in Q&A. If asked, LinkedIn is opt-in, read-only, in her own browser, and "experimental today" (the close's Next line).

**Re-pin values.** The backend fixes merging at 6 AM are followed by a **re-pin** (demo-day-checklist.md). Path scores, which target ranks first and which path is Path 1 can move. They are marked **Lorinda C.** (the first-ranked path's target as pinned now), **Paul N.** and **0.09 and 0.07**. Re-read them from `./scripts/demo.sh show` and the replay after the re-pin.

Then:
- Don't say a number that isn't in [Numbers we can say](#numbers-we-can-say).
- Run the deck in presenter mode. The notes window shows each slide's `notes`; this script is built on them.
- Time the whole thing twice. If it runs long, use the [short version](#timing). Slides 11 and 12 compress first.
- Number keys 1–9 jump only to slides 1–9. For slides 10–14, use → from slide 9, **End** for the close (14), and ← from the close for 13 and 12 (see [Navigation](#400-room-path)).

**Every line in the live demo is backed by one real run:** `r_dbbaeb5f713f`, pinned with `./scripts/demo.sh pin`. Kenny Ro (our teammate, Waterloo CS/BBA) ran his own goal with his GitHub link, recognised someone in the orbit, and that person vouched by voice on the Path Card.

**Who it's for.** StanLead lets you **reach anyone through people you already know**. It's built for creators, Stan's world. The deck tells the creator story (Kay's brand deal). Our first real user is a student, and the same engine runs both.

**The one-line version:** you give a goal and one link. StanLead's AI researches the people who can say yes and the people around them; code checks every public link against its quote and throws out what it can't verify. You tap who you recognise. It writes the path, what to say and the ask, and makes a Path Card your friend vouches on by voice. For a creator, the card's button opens her Stan page.

**The real run, in numbers** (internal: don't read the names aloud; source: the run's snapshot, `sqlite3 data/bridge.db "select snapshot from runs where id='r_dbbaeb5f713f'"`):

| What | In the run |
|---|---|
| Input | profile: GitHub `github.com/itsmarsss`; goal "Get a 20-minute chat with a product manager at Shopify about breaking into PM" (the pinned run also has his name and a one-line about: `demo.sh` passes `--name` and `--about`) |
| Targets (fit) | Cole Ashworth (0.85, flagged **stale** from his own post; don't speak this aloud), Lorinda Chaney (0.75, PM, Talent), Paul Neuhart (0.60, Senior Product Lead, Shopify Flow) |
| Orbit | 10 people; **58 pages read, 7 links verified, 1 rejected** |
| The rejected link | a podcast transcript misspells a target's name ("Paul Nuhort"): `name_missing`, thrown out |
| Recognised | **Nikolai Garnett**, in Paul's org ring, tapped **Know a bit** (closeness 2) |
| Paths | You → Nikolai → Lorinda, You → Nikolai → Paul (the stale target's paths drop below) |
| Receipt on the Nikolai hop | A post Paul shared (original author Ethan Seldner) names Nikolai on the Shopify Foundations team: "Work with Nikolai Garnett on our analytics product…" |
| Path Card | `zcbf-LQGr0` on the Lorinda path, Nikolai's recorded voice vouch, level **Intro**, not yet accepted |

---

## What makes us different (say these, in this order, if nothing else lands)

1. **Proof, not plausibility.** Every public link is quote-checked against its source; the rejected count is on screen. "A podcast misspelled his name, so we threw the link out. We don't guess."
2. **It worked for a real person last night.** Kenny recognised a friend near Shopify's product team, and that friend vouched by voice.
3. **It catches stale facts.** It flags a target whose own posts say they may no longer fit. (Say it in general terms; never name the person or the change.)
4. **The judge participates.** They text StanLead from a phone and get a path back.
5. **Recognition, not import.** We never ask for contacts; you recognise people in the orbit.

Voice input and written-for-you messages are not on this list on purpose: everyone has them. On voice, the line is "he sends it himself; his friend's voice vouches."

## Setup (before you start talking)

- Laptop: the deck in presenter mode, on slide 1. The browser behind it.
- Demo host env: **`MEMORY=0`** for the demo (so no "You told StanLead…" pill from rehearsals shows up). (demo-day-checklist.md recommends the same.)
- Tab 1: `https://[HOST]/?demo=demo`. The pinned saved real run (`./scripts/demo.sh pin`, on the hosted DB). The profile shows Kenny's GitHub link; the goal field holds his goal.
- Tab 2: `https://[HOST]/?mock=1`, the example replay. Last fallback only; say the names are illustrative.
- Nikolai's Path Card link (`/c/zcbf-LQGr0?k=…`, or the re-pinned card's link), open on the second phone, volume up.
- The stage phone for Text StanLead, with the StanLead number on a card ([STANLEAD TEXT ADDRESS]). Default: `/dev/phone` on the sim deploy. Real iMessage only if the BlueBubbles smoke test passed (demo-day-checklist.md).
- Chrome zoom 110%, notifications off.

---

## 4:00 room path

Room judging is **4:00** (dev/hack-detail.md). Judges score functionality, creativity and requirements, plus the Best for Creators, Most AI Native and Best Design tracks. This path runs **3:43**, leaving about 15 s spare. It uses the same slides; only the clicks and the lines change. The [full script](#full-script) is below, for finals or a longer slot.

**Navigation.** → (or space) advances one click. Number keys **1–9 jump straight to slides 1–9**, landing on their first click. There are no number keys for slides 10–14:
- **Slide 10:** from slide 9, press →. Or press 9, then → through slide 9's two clicks.
- **Slides 11–12:** → on through slide 10.
- **Slide 14 (close):** **End** jumps there.
- **Slide 13:** press **←** on the close's first click to land on slide 13's last click.

To skip clicks inside a slide, double-tap → quickly. From the demo, press **8** to come back to the deck.

| Slide | Clicks to show | The one line to say | Sec |
|---|---|---|---|
| 1 Title | s0, s1 | "Your first brand deal is one friend away. StanLead finds that friend: AI researches who can say yes, ranks paths through people she already knows and writes the ask in her voice, and code referees every public link." | 11 |
| 2 The problem | s0, s1, s2 | "Kay wants her first brand deal. Her cold DM to Maya: read at 9:41, no reply. But Kay knows Jordan, and Jordan knows Maya. She just can't remember that." | 14 |
| 3 How it works | all 5 (s0–s4) | **The brief's three parts, said explicitly:** "She types a goal and her Stan link. Part one, who to reach: the AI ranks three people who can say yes, and Maya fits best. Part two, who can introduce her: the people around Maya, each with a source, and she recognises Jordan and taps. Part three, what to talk about: the path lights, with a talking point quoted from the page that links them." | 30 |
| 4 In her voice | s1, then → → to s3 (skip s0, s2) | "The AI learns her voice from her own Stan page, so the ask sounds like her, and code cuts any invented claim about her. She sends it herself." | 13 |
| 5 The honesty gate | s0, s1, s2 (skip s3) | "The AI proposes every link; code opens the page. Both full names near the quote: verified. Only 'Chen': rejected. A surname alone never counts." | 15 |
| 6 Proof | s0 (skip s1) | "Across four live runs: 38 links proposed, 29 rejected, 9 verified. Only the verified ones are drawn." | 7 |
| 7 A real run | s0, s1 | "This is a real run from last night, replayed from its saved pages: one goal, the same three answers." Switch to Tab 1. | 6 |
| Live demo | 4 beats (below) | see below | 75 |
| 8 Path Card | press 8, then → → to s2 (skip s0, s1) | "What travels is the Path Card: a friend vouches by voice, and one button opens her Stan page for the brand." | 10 |
| 9 Text StanLead | s0, s1 | "No app needed: text it a goal. On our test phone, cached run, the path lands in 43.3 seconds; your own cold run takes about a minute." Hand a judge the phone: "The number's on this card. Text it your own goal." | 10 |
| 10 Just ask | → to s0, then s1, s2 (skip s3) | **Most AI Native:** "Or she just asks. It's an agent: the model picks the tools, up to eight a turn, and every card it shows is built from a tool result, never from the model's own words." | 10 |
| 11 How it's built | skipped: from slide 10, press **End** | If asked: press 9, then → six times (lands on slide 11's first click). | 0 |
| 12 Built to work live | skipped | If asked: from the close, press ← three times (lands on slide 12's last click). | 0 |
| 13 Hard to copy | from the close, press ← once to land on slide 13's last click | "Built on Stan, with rules from live misses. It never logs in as you, and it's checked: 1,422 tests, all passing." | 10 |
| 14 Close | → to s0, then s1, s2 | "One engine, any ask. Next: Stanley's voice, Studio clips on the Path Card, and, with her permission, her collaborations through creator APIs. That's StanLead: a source for every public link, a friend who vouches, her Stan page one tap away. Thank you." | 12 |
| | | **Total** | **3:43** |

**Live demo, 75 s, 4 beats** (Tab 1, the saved real run; roles or first initials only):

| Beat | Do | Say | Sec |
|---|---|---|---|
| 1. Research | Kenny's GitHub link and goal, **Find who can say yes**. The research loader ticks; the targets' faces turn up; then the orbit screen: **Your paths** (empty) and the **Tap anyone you know** list. | "Our teammate Kenny's real goal: a chat with a PM at Shopify. Three people who can say yes, each with a source, and everyone around them, in one list." | 15 |
| 2. Sources checked | Open **Sources checked**; click **rejected**. | "58 pages, 7 links verified, 1 thrown out: a podcast misspelled the name. We don't guess." | 15 |
| 3. Tap and path | Tap Nikolai G.'s row, **press 2**. **Your paths** draws You → friend → target. **Find my path**; point at the receipt; open the ask. | "He recognised a friend and tapped. The path draws through that friend, with a receipt on the hop, and the ask is written for him to send himself." | 20 |
| 4. The real vouch | **Create Path Card**; hold up the second phone; play the vouch (about 8 s). | "His friend opened the card, chose Intro and recorded this." [play] | 25 |

**What was cut, and why it costs the least:**
- **Slides 11–12 (how it's built, built to work live):** the agent slide (10) carries Most AI Native, and the demo shows it works. Both are the first things to bring up in Q&A.
- **Slide 4 s2, slide 5 s3, slide 6 s1, slide 10 s3:** detail behind points already made. The demo's rejected list shows the gate live.
- **Slide 8 s0–s1:** the real vouch was just played; only the brand's view and the Stan page button are new.
- **The demo's /people beat:** optional; skip it in the room.
- **Kept on purpose:**
  - all of slide 3: it states the brief's three parts (requirements)
  - the demo (functionality)
  - the chat agent (Most AI Native)
  - the voice and Stan page lines (Best for Creators)
  - the close's "Next" line, which names Stan's own products
  - the full animations on slides 1–3 (Best Design)

## Full script

Fourteen slides, all in the main flow, plus the live demo between slides 7 and 8. Each slide has one table, with one row per click. "s0" is the slide as it arrives; each later "s" is one more click (from the slide's `steps:`). The last row of each table is the slide's `[→ next]` line, word for word. The lines are the slides' `notes`, lightly smoothed for speaking, with the honesty fixes applied. Speak to the slide; don't read it.

[SPEAKER 1] talks the slides. [SPEAKER 2] drives the demo while [SPEAKER 1] talks.

### Timing

Durations assume about 160 spoken words a minute, plus a second per click for the animation.

**Natural total: about 17:30** (17:45 with the optional /people beat). That's every line on every click. No line is cut to fit a clock.

| # | Slide | Suggested | Clock at start |
|---|---|---|---|
| 1 | Title | 40 s | 0:00 |
| 2 | The problem | 50 s | 0:40 |
| 3 | How it works | 1:30 | 1:30 |
| 4 | In her voice | 1:20 | 3:00 |
| 5 | The honesty gate | 1:25 | 4:20 |
| 6 | Proof | 40 s | 5:45 |
| 7 | A real run | 35 s | 6:25 |
| — | Live demo | 1:15 (+15 s optional /people) | 7:00 |
| 8 | Path Card | 55 s | 8:15 |
| 9 | Text StanLead | 1:00 | 9:10 |
| 10 | Just ask | 1:25 | 10:10 |
| 11 | How it's built *(compressible)* | 1:40 | 11:35 |
| 12 | Built to work live *(compressible)* | 1:55 | 13:15 |
| 13 | Hard to copy | 1:30 | 15:10 |
| 14 | Close | 50 s | 16:40 |
| | **End** | | **17:30** |

**Short version: about 7:20.** Every click still advances, because the animation needs it. On the clicks listed here, advance without speaking, or say only the bolded short line.

| # | Skip (advance silently) | Short line instead | Short time |
|---|---|---|---|
| 1 | transition | s1: **"StanLead finds that friend, and code referees every public link it shows."** | 20 s |
| 2 | transition | — | 35 s |
| 3 | s0 second half, transition | s2: **"Part two: the people around Maya, each with a source."** | 55 s |
| 4 | s0, transition | s3: **"If an invented claim about her survives, code cuts it. All 4 test drafts now pass, up from none."** | 45 s |
| 5 | s0, transition | s3: **"She sees the verified link drawn and the reject listed, never drawn."** | 45 s |
| 6 | s1, transition | — | 18 s |
| 7 | transition | — | 20 s |
| Demo | beat 7 (/people) | — | 1:15 |
| 8 | s1, transition | — | 25 s |
| 9 | s0, transition | s1 plus the handover | 25 s |
| 10 | s0, s3, transition | s1 + s2: **"It's an agent: the model picks the tools, and every card comes from a tool result."** | 12 s |
| 11 *(compressible)* | s0, s1, s3, transition | s2: **"AI does the work. Code referees: verify.ts on every public link, messages.lint.ts on every message."** | 10 s |
| 12 *(compressible)* | s0, s1, s3, s4, transition | s2: **"The eval fails on any hallucinated link. 1,422 tests, all passing."** | 10 s |
| 13 | s0 | s1 only | 20 s |
| 14 | s0, transition | — | 25 s |
| | | **Total** | **about 7:20** |

In the short version, never skip: slide 7 s1, the demo's rejected list, the vouch, the Text StanLead handover, or the close's "Next" line (14 s1). If you need even less time, use the [4:00 room path](#400-room-path).

### 1. Title (40 s) · 0:00

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | The mark draws itself; "StanLead" rises in. | "Your first brand deal is one friend away. You just don't know which one. This is StanLead." |
| s1 | Lockup; tagline ends "someone you already know." | "StanLead finds that friend. A creator pastes her Stan Store link and a goal. AI researches who at the brand can say yes, ranks the paths through people she already knows, and writes the ask in her voice. And code referees every public link it shows. We built it at HackAI 3.0, here in Toronto, on Stan." |
| → transition | | "So why doesn't she just message the brand? Because she can't reach the person who can say yes." |

### 2. The problem (50 s) · 0:40

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | Kay Brooks (creator) and Maya Lee (Glow Recipe). Example label. | "Meet Kay, our example creator. She has 40k followers and wants her first brand deal. The person who can say yes is Maya, who runs creator partnerships at Glow Recipe." |
| s1 | One cold DM: "Read 9:41". No reply. | "So Kay does what everyone does: she sends a cold DM. Read at 9:41. No reply. That's how most cold pitches to a brand end." |
| s2 | Jordan Park, "Her friend", between them. | "Here's the thing. Kay already knows Jordan, and Jordan knows Maya. A friend's intro gets read in a way a cold DM doesn't. She just can't remember who that friend is." |
| → transition | | "Ask her to list everyone she knows who knows someone at that brand, and she'll draw a blank. Show her the faces, though, and she'll spot Jordan in a second." |

### 3. How it works (1:30) · 1:30

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "You don't remember your network. You recognise it." Goal, Knows, `stan.store/kaybeauty`, Sells. | "Here's the insight. Ask a creator who she knows at a brand and she goes blank. Show her a face and she knows at once. So Kay gives StanLead one goal, a friend's name and her Stan link, and it reads her store to learn what she sells." |
| s1 | Part 1, "Pick who you want to reach": three targets, "Best fit for the goal". | "Part one: who to reach. StanLead's AI researches and ranks three people who can actually say yes, each with a reason. Maya Lee runs creator deals at Glow Recipe, right in Kay's niche, so she's the best fit." |
| s2 | Part 2, "See who can introduce you": eight people in two rings around Maya. | "Part two: who can introduce her. StanLead maps eight people around Maya from public pages and search results. The inner ring is linked to Maya on a page; the outer ring works at Glow Recipe. Every one comes with a source." |
| s3 | Jordan glows; she taps him. | "Kay named Jordan when she set her goal, so StanLead checked him first, and there he is, right next to Maya. She doesn't have to remember anyone. She recognises Jordan and taps." |
| s4 | Part 3, "Get things to talk about": You → Jordan → Maya lights, with the "on a panel together" quote. | "Part three: what to talk about. The path lights up: Kay, to Jordan, to Maya. And the opener comes straight from the page that shows Jordan and Maya on a panel together. That quote is on screen so you can see it, not take our word for it." |
| → transition | | "A path is only half of it. Next: the ask itself, written in Kay's own voice." |

### 4. In her voice (1:20) · 3:00

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "Generic draft": "Hi Jordan," … "Thanks, Kay". | "Part three of the brief: what she actually says. Here's her ask to her friend Jordan the way a template writes it: the same note for everyone, signed off 'Thanks, Kay.' Kay never signs off." |
| s1 | The ask in her voice. "She sends it herself. StanLead never sends anything." | "So the AI learns her voice from her own Stan page and posts, and writes the ask the way she'd write it. This is real output from our example run. She sends it herself. StanLead never sends anything." |
| s2 | "Opener to Maya · example draft", "1 problem": "mostly college students in Toronto" flagged. | "The AI writes; code checks what it says about her. In this example draft, the AI added that her audience is mostly college students in Toronto. That's on none of her pages, so code flags it." |
| s3 | "Passes the checks". "4 drafts, 2 test creators, before → after the checks." | "The AI rewrites it once, and code checks again. If an invented claim about her audience or history survives, code cuts that sentence before she sees it. Offers and prices are checked against her store. Across 4 drafts on 2 test creators, openers went from 91–114 words down to 49–58, and all 4 now pass the checks, up from none." |
| → transition | | "Same rule for the people we put on her map: the model proposes, and code decides." |

### 5. The honesty gate (1:25) · 4:20

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "Code decides." One proposed link: Jordan Park and Maya Lee. Example label. | "The AI does the research: it reads public pages, finds the people, and proposes every link between two people. Here's one it proposed, with illustrative names: Jordan Park collaborated with Maya Lee. Before she ever sees it, code checks it against the page it cites." |
| s1 | "Then, for each link": the page names Glow Recipe; quote on the page; both full names near it. "Verified · shown as a connection". | "Code opens the page it cites. First, is this page about our Maya Lee? It names Glow Recipe, her company, so yes. Then the link: the quote is really on the page, and both full names sit within 600 characters of it. Verified." |
| s2 | Alex Chen and Maya Lee. "Only 'Chen'. A surname never counts." | "Now a second proposal: Alex Chen and Maya Lee. The page passes, and the quote's there, but the page only ever says 'Chen'. A surname alone never counts. Rejected: full name not near the quote." |
| s3 | "What she sees": the verified link drawn, the reject listed with its reason. | "So she sees the verified link drawn, and the reject listed with its reason, never drawn as a connection. Every public link goes through this. If she opts in to her own LinkedIn, those links are labelled as hers, never counted as proof. And it's not hypothetical: in a live run, our AI once tied a Marcus Chen to a public figure through a quote that never named him. The gate now rejects exactly that. And we never look up or show anyone's email or phone number." |
| → transition | | "That's one link. Here's what the gate did across four real runs." |

### 6. Proof (40 s) · 5:45

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | 38 squares sort: 29 rejected, 9 verified. | "Across four live runs on real pages on Dec 6, one per goal, the AI read 215 pages and proposed 38 links. Each square is one of them. The gate rejected 29. 9 were verified." |
| s1 | Only the 9 verified are drawn. | "Only those 9 verified links get drawn. A rejected link is never drawn as a connection: she sees the count and the list with reasons, so she can trust every line that is drawn. And names we saw on a page but couldn't check are listed last as unverified, never drawn or counted. Tapping one runs the check first." |
| → transition | | "Enough slides. A real run." |

### 7. A real run (35 s) · 6:25

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "A real run. Real web. Real pages. Every link has a source." | "Enough of the example. This is a real run from last night, replayed from its saved pages. Real web, real pages, and every link on it has a source you can open." |
| s1 (**mandatory**) | "One goal. Three answers." The brief's three parts. | "One goal, three answers. They're the brief's three parts: who you want to reach, who can introduce you, and what to talk about. Let's see them on the real run." Switch to Tab 1, the saved real run. |
| → transition | | (said after the demo, below) |

### Live demo (1:15, +15 s optional) · 7:00

Tab 1, the saved real run (`?demo=demo`). [SPEAKER 2] drives. Refer to real people by role, or first name plus initial; never mention a target's job history. Real-run detail for each beat is in [Demo notes](#demo-notes-real-run-detail-behind-each-beat).

| Beat | What lands on screen | What to say |
|---|---|---|
| 1. Research (7:00) | Kenny's GitHub link and goal. Click **Find who can say yes**. The research loader ticks off its steps and the targets' faces turn up. | "Our teammate's run: his GitHub link and one goal, a chat with a product manager at Shopify. Answer one: three Shopify product people who can say yes, each with a source." |
| 2. The orbit screen (7:12) | Left: **Your paths**, still empty, "Tap people you know below." Right: one list, **Tap anyone you know**; the chips filter it to one target. Click any row's source: the page opens at the quote. Come back. | "Everyone found around the targets, in one list. Click any source, and the page opens at the exact sentence." |
| 3. Honesty (7:22) | Open **Sources checked**: 58 pages · 7 verified · 1 rejected. Click **rejected**. If the list ends with names marked "Not verified", point at them. | "58 pages read, 7 links verified, 1 rejected. A podcast misspelled one target's name, so the link was thrown out. We don't guess." If "Not verified" names show: "Seen on a page, never drawn or counted until checked." |
| 4. Tap (7:34) | Tap Nikolai G.'s row, **Know a bit (press 2)**. **Your paths** draws You → friend → target. Then **Find my path**. | "Answer two: he recognised a friend on the product side and tapped. Watch his paths draw. His taps make the paths." |
| 5. Results (7:44) | The path through his friend to a product manager, with the receipt. Open **Things to talk about**, then the ask. | "Answer three: the path runs through his friend, with a receipt: a post from the target's team names the friend. Then things to talk about, and the ask. He sends it himself." |
| 6. Path Card and vouch (7:55) | **Create Path Card**. Hold up the second phone. Play the vouch (about 8 s). | "His friend opened the card, chose Intro and recorded this." [play the vouch] If there's a `[REPLY]`, show it; otherwise say nothing about a reply. |
| 7. /people, optional (8:10) | Open `/people`: Goals, Leads, Network; this run under Goals, with its best path and its Path Card. | "And it all lands in one place: his goals, his leads and his network, with this run, its best path and its card." Back to the deck by 8:15 (8:30 with this beat). |
| If it breaks | | Reload the saved run. If the host is down, use the example replay (`?mock=1`) and say the names are illustrative. |
| → transition | | "You just heard a real vouch. Here's what travels with it: a friend vouches, and the brand comes to her." |

### 8. Path Card (55 s) · 8:15

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | Jordan's phone: intro, mention, advice only, not now. He taps Intro: Confirmed. Example label. | "Here's what she actually sends: a Path Card. Her friend Jordan opens it and picks how to help: intro, mention, advice only, or not now. Nothing goes out without them, and Jordan taps Intro." |
| s1 | An eight-second voice note (0:08); the card in Maya's view: Vouched. | "Jordan records an eight-second voice note, and the card lands with Maya at Glow Recipe: the path, the public sources behind it, and Jordan's voice right on top. Only quote-checked public pages count as proof here; her own LinkedIn data never shows up as proof on a card. That's the part a cold pitch never has." |
| s2 | "A friend vouches. The brand comes to her." **Book on Kay's Stan page**: Accepted. | "One button: Book on Kay's Stan page. StanLead just opens her Stan page, and Maya books there. StanLead never sends anything itself. Her audience turns into income through someone she already knows." |
| → transition | | "And she doesn't even need an app to start one. She can just text it a goal and get a path back." |

### 9. Text StanLead (1:00) · 9:10

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "No app. Text it a goal, get a path back." The example thread, with the times on the left. "Measured on a test run · simulated phone, cached". | "No app needed, nothing to install. She texts StanLead a goal and who she is, it asks who she already knows, and it texts back. Those times on the left are from one test run: three seconds in, it's looking for who can say yes; about twenty-three seconds in, it sends the people around the brand contact, and she just replies with a number." |
| s1 | The path, the ask and the Path Card link land at 43.3 s; the card opens. | "43.3 seconds after her first text, the path, things to talk about, the ask and the Path Card link have all landed. That's our test phone, on a cached run; your own cold run takes about a minute. She taps the link, and the card's ready to send to Jordan." Hand a judge the stage phone with [STANLEAD TEXT ADDRESS] on its card. Aloud: "The number's on this card. Text it your own goal." |
| → transition | | "And if she'd rather talk than text, she just asks." |

### 10. Just ask (1:25) · 10:10

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "Just ask." The chat, "In Chrome's side panel, and at /chat." Kay's question: "Who runs creator partnerships at Glow Recipe?" Example label. | "Or she just asks. StanLead is a chat in her browser: it lives in the Chrome extension's side panel, and at /chat in the web app. Kay types one question: who runs creator partnerships at Glow Recipe?" |
| s1 | "It picks the tools." Steps tick: "No one saved at Glow Recipe yet", "Searching creator partnerships at Glow Recipe", "Reading…". | "Now it's an agent. On every move, the strong model picks one tool and runs it, up to eight a turn. Here it checks the people she's already saved first, finds nobody at Glow Recipe, so it calls web_leads, which searches the web and reads the pages it finds." |
| s2 | People cards with source pages. "Every card is built from a tool result, never the model's words." | "Back come people, and each card carries the page that names them in that role. The model never writes a card; the server builds every card from a tool result, so if no page said it, there's no card. Live, one turn asking for casting producers at MrBeast came back with sourced leads in about thirty seconds." |
| s3 | She taps **Save**: "Saved as someone you want to meet". **Your people**: Goals, Leads, Network. | "She taps Save, and Maya lands in her People page, under Leads, with the page as her receipt. That's her own CRM: her goals, her leads, and everyone she knows, in one place." |
| → transition | | "So the model chooses the moves, and code decides what she gets to see. That split is the whole system." |

### 11. How it's built (1:40, compressible) · 11:35

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | Stan link + goal, from Web, iMessage and Extension, into one server; the cache (search · pages · text-model calls). | "Here's what's under the hood: one Next.js server. Her Stan link and a goal come in from the web, by iMessage or from the Chrome extension, and a run is eight steps in two phases. Underneath, every search, page read and text-model call is cached, so a run replays exactly." |
| s1 | "AI does the work." | "The model does the real work in every step. It reads her page, finds the targets, proposes the links between people, explains each ranking and writes the ask in her voice." |
| s2 | "Code referees." verify.ts and messages.lint.ts. | "And code is the referee. Targets and paths are scored in code, and nothing reaches her without passing the gate: verify.ts checks that every public link's quote is really on its page, and messages.lint.ts checks every message for invented claims about her. If she opts in, her own LinkedIn can add mutuals, read-only, from her own browser. That's labelled as her data and never counted as proof." |
| s3 | Results stream out; "Runs on its own"; "After your taps". | "Results stream out as it works: to the web app, to the chat, to Text StanLead, to a Path Card, and into People, her own CRM. The chat is an agent too: it picks tools like start a run, tap, find paths or find leads, and every card it shows comes from a tool result, never from the model's own words. Her taps come straight back into phase two, and it ranks again." |
| → transition | | "An architecture's only worth something if it holds up on stage, so here's what we did to make it work live." |

### 12. Built to work live (1:55, compressible) · 13:15

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "One command checks it all." `pnpm run doctor`, "0 critical failures", "Timed on the dev laptop, Dec 6." | "Before we go on stage, one command, pnpm run doctor, checks the env, the database, the disk and our saved demo run, and makes one tiny live call to search and to each model. On the dev laptop it took a second and a half, and it exits with an error if anything critical fails." |
| s1 | "A step fails. The demo doesn't." Live run → Saved run → Offline replay; "Cached by hash". | "Every step in a run has its own time limit, from 8 to 40 seconds. Past it, the step keeps what it found and the run moves on. If the live run errors, we switch to a saved real run; every search, page read and text-model call is cached by hash, so it replays exactly. Behind that is an offline replay, labelled as an example." |
| s2 | "Any hallucinated link fails the eval." 28 checks per goal; 1,422 tests. | "Trust comes from the eval. It runs offline on a synthetic world of pages, re-checks every link a run would show against its saved page, with 28 checks per goal, and fails on any hallucinated link. In this run it caught a link the model made up. On top of that: 1,422 tests in 112 files, all passing." |
| s3 | "We break a page on purpose. The eval catches it." `pnpm eval --corrupt`, "FAIL, exit 1". | "And we test the tester. With --corrupt, the eval overwrites one saved page after the run. Both links that cited that page fail, and the run exits with code 1. The names here are the synthetic fixture's." |
| s4 | "Fast and cheap enough to run live." Goal to people; per run; first text to Path Card. | "It's also fast and cheap enough to run live. About 60 seconds from goal to people, the median of four live runs at once. Three to four cents a run, measured on live runs on December 5th. And 43.3 seconds from first text to Path Card, on a simulated phone with a cached run." |
| → transition | | "Anyone could build the pipeline. What's hard to copy is the trust we've built into it." |

### 13. Hard to copy (1:30) · 15:10

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | "Easy to trust." Three cards: "Built on Stan." (checks the store is hers); "A trust layer built from live misses." (namesakes, shared names, team rosters); "Private by design." (never logs in as you, never sends for you). | "Last thing: why this is hard to copy, and easy to trust. It's built on Stan: it reads what she sells and who it's for from her Stan Store, checks the store is really hers, writes from her own bio and product descriptions, and opens her Stan page for the brand. The AI researches, ranks and writes; code is the referee, with rules that came from live misses: a namesake's page, a doctor who shares a founder's name, a team roster read as friendships. And it's private: nothing to import to start, it never logs in as you, and it never sends for you. LinkedIn is opt-in and read-only, in your own browser; our server never touches it. People-data brokers are blocked in code." |
| s1 | "Checked, and counted." "Public links quote-checked. Corrupt one page and it fails." 1,422 tests; 43 · 28 · 46. | "And it's checked and counted. Public links are quote-checked, and our eval re-checks every one a run would show against its saved page; corrupt one page on purpose and it fails. Your own LinkedIn data is labelled as yours, never used as proof. That's 1,422 tests, all passing, 43 writing rules on every message, 28 checks the eval prints for every goal, and 46 decisions written down as we made them." |
| → transition | | "And none of that is specific to brand deals." |

### 14. Close (50 s) · 16:40

| Click | What lands on screen | What to say |
|---|---|---|
| s0 | Galaxy. "One engine. Any ask." | "Pull back, and it's not one orbit. It's the same engine for any ask: a brand deal, a podcast slot, a collab, a sponsor, a speaking gig, even a coffee chat. Every public link has a source, and the person vouching actually knows her." |
| s1 (**mandatory**) | "Next": Stanley's voice, Studio clips, "Her LinkedIn, opt-in", creator APIs "with permission". | "What's next. We'll use the voice Stanley's already learned, put a Studio clip beside the voice note on the Path Card, and harden the opt-in LinkedIn sync: it reads her own connections, read-only, in her own browser, and it's experimental today. And only with her permission, we'll read her collaborations through the platforms' own creator APIs." |
| s2 | "StanLead. A source for every link. A friend who vouches. Her Stan page, one tap away. Thank you." | "That's StanLead. A source for every public link, a friend who vouches, and her Stan page one tap away." |
| → transition | | "Thank you. Text StanLead and try it yourself, or ask us anything." |

Then take questions while the judge's texts arrive. Read the last one aloud when it lands.

**If the run breaks:** Tab 1 is a saved real run, so reload it. If the host is down, use Tab 2 and say the names are illustrative.

### Demo notes (real-run detail behind each beat)

**Input.** [CHECK at rehearsal: the pinned run also has his name and a one-line about (`demo.sh pin` passes `--name` and `--about`). Don't say "he typed nothing else" unless you show D48 live: a run with only the link, where the feed reads "Reading your page… you're Kenny Ro".]

**Targets.** The first target is flagged stale from his own post (`targets[0].stale`, `left_org`; commit 4f37a62). Don't say this on stage: it's a real person's job change. If a judge asks how StanLead handles out-of-date facts, answer in general: "a target's own farewell or new-job post marks them as maybe out of date, and their paths drop down." If the re-pin changes the order, re-check which target ranks first.

**Orbit and rejected list.** Source: run snapshot, `stats` (pagesRead 58, edgesVerified 7, edgesRejected 1); `rejected[0]`: a podcast transcript that misspells the target's name, reason `name_missing`. If a judge asks "why so strict?": the quote must be on the page, both full names close to it (D35: a surname alone never counts), and the page must name the target's company (D30). Across four cold runs it threw out 29 of 38 (slide 6).

**Orbit screen.** Since round 6 the app shows a research loader, then the orbit screen: **Your paths** on the left (empty until a tap: "Tap people you know below") and one **Tap anyone you know** list on the right, filtered by the target chips. The honesty counter lives under **Sources checked**. [CHECK at rehearsal that the saved run renders this way.]

**Tap.** Tap the row, then press 2 (Know a bit), not 1: the replay needs closeness 2 to match the recording.

**/people (optional).** Goals, Leads and Network in one place; this run shows under Goals with its best path and Path Card. Skip it in the 4:00 room path. Don't open Smart Scout suggestions or LinkedIn counts there.

**Results.** Source: run snapshot, `paths[0].orgEvidence`: a LinkedIn post a target reshared, naming Nikolai on the Shopify Foundations team; `messages["p_nikolai-garnett_lorinda-chaney"]` (three talking points, each with a source). **0.09 and 0.07**: don't read scores aloud; if a judge asks, read them off the screen after the re-pin. The weakest link on screen is "both at Shopify, a large organisation": say so if asked. It's honest. Your voice / Generic is not in the demo; slide 4 covers it.

**Path Card.** Source: `cards` row `zcbf-LQGr0` (status `vouched`), `vouches` row (level `intro`, audio recorded). **Don't claim a reply or an acceptance.** Since PR #145 the card shows "What {name} sells" and the button reads "Book on {name}'s Stan page". [CHECK how both render for Kenny, whose link is GitHub, not a Stan Store.] After the re-pin, the card id changes only if the path changes; [CHECK the card opens with the vouch from the re-pinned run]. Vouch text (Text StanLead runs only): the demo run was started on the web, so a vouch sends no text. If you rehearse a Text StanLead run instead, the vouch texts the presenter's phone at once: keep the phone unmuted. Each level texts once per card, so rehearse on a copy or vouch at another level first and flip to Intro live.

**Text StanLead, measured on our test phone (sim), cached run:**

| After the first text | What arrives |
|---|---|
| 0 s | "On it. Who are you…" |
| 3 s | after their one-line profile: "Looking for who can say yes…" |
| 23.5 s | a numbered list of people near the target, plus a "Prefer tapping?" link |
| ~30 s | they reply "1": "Got it: [name]. Finding your best path…" |
| 43.3 s | the path, things to talk about, the forward-ready ask, the Path Card link |

Source: `/tmp/live2-report.md`, "Text Bridge" (the product's old name): run `r_9fb6b0dfbcc0`, `MESSAGING=sim`, warm cache; cold is about +10 s, so "about a minute" for a judge. It was measured before the "Anyone you already know?" question; tell the judge "skip" is fine. If the BlueBubbles smoke test didn't pass, run the judge's turn on `/dev/phone`, say "this is our test phone", and don't say "iMessage". Suggest a goal if they freeze: "[e.g. I want to get my band on a local festival lineup]". Don't warm the judge's goal.

**Q&A, creators.** If a judge asks what's next for creators, use the close's "Next" line. Say "next", never "we have". [BACKUP-CREATOR: only if a `backup-creator` run is pinned, open `/?demo=backup-creator` and say "this is a pinned creator run".]

**Q&A, memory.** Memory is per user, and untapping someone forgets them. It is off (`MEMORY=0`) on the demo host. Don't claim it worked on real data.

**Cut from earlier drafts:** a real-run hook before the title, the stale-target line, the Your voice / Generic flip in the demo, the names-field beat, shared places (the real run has no `place.shared`), and "StanLead remembers".

---

## 60-second cut

For the final Build in Public video, a hallway, or a finalist stage that runs short.

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Phone: the Path Card, the ask | "Last night our teammate Kenny reached Shopify's product team through someone he already knew. Here's the ask and the vouch." |
| 0:08 | Input: GitHub link + goal; **Find who can say yes** | "StanLead lets you reach anyone through people you already know. His GitHub and a goal." |
| 0:15 | Target tabs | "Three people who can say yes, each with a source." |
| 0:24 | Orbit; source chip; **rejected** | "58 pages, 7 links verified, 1 thrown out: a podcast misspelled his name. We don't guess." |
| 0:33 | Tap Nikolai G., **Know a bit**, **Find my path** | "He doesn't remember his network. He recognises it." |
| 0:40 | Results: path, receipt, messages | "Who can say yes, who can introduce you, what to say. He sends it himself." |
| 0:48 | Phone: the vouch plays | "And his friend vouches by voice. For a creator, the same engine runs a brand deal, and the card opens her Stan page." |

## 30-second cut

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Orbit around Shopify's product people, the counter | "StanLead lets you reach anyone through people you already know. It finds who can say yes, shows the people around them with a checked source for every public link, and throws out what it can't verify." |
| 0:12 | Tap → results | "Our teammate Kenny recognised a friend. StanLead wrote the path and the ask." |
| 0:21 | Phone: the vouch plays | "And that friend vouched by voice. Built for creators, first used by a student." |

---

## Numbers we can say

Only these. Each one is measured, and the source is given. The deck reads its numbers from `deck/src/content/numbers.ts`.

| Say | Number | Source |
|---|---|---|
| This run's honesty counter (demo) | **58** pages read, **7** links verified, **1** rejected | run `r_dbbaeb5f713f`, snapshot `stats`; re-check after the re-pin |
| The one rejected link | a podcast transcript misspelled the target's name (`name_missing`) | snapshot `rejected[0]` |
| Targets in this run | 3 Shopify product people in 25 s; 10 people around them | DEVLOG "first real recognition test" |
| Across runs (slide 6) | 4 cold first runs, one per goal (round four, after all fixes, Dec 6): **215** pages read, **9** verified (all distinct pairs), **29** rejected. 29 of 38 proposed links thrown out, about 3 of every 4 | `/tmp/live4-report.md`, "Pitch numbers". The only source for across-run counts. Don't quote the counts in `/tmp/live2-report.md`: they come from earlier runs, before the D43 de-duplication |
| Live testing | several live rounds overnight | DEVLOG (round numbering differs between entries: don't give a count) |
| Time from goal to people | median about 60 s, with 4 runs at once | `/tmp/live2-report.md`. Used only for this timing |
| Text StanLead end to end | 43.3 s from first text to Path Card link (people list at 23.5 s). Always say "on our test phone, cached run". Cold is about +10 s: "about a minute" | `/tmp/live2-report.md`, "Text Bridge" (run `r_9fb6b0dfbcc0`, sim) |
| Text StanLead over real iMessage | [REAL IMESSAGE TIME] | **BlueBubbles smoke test 3, not measured yet** |
| Messages got shorter and passed the checks | 4 drafts on 2 test creators: before, 0 of 4 passed (openers 91–114 words); after, 4 of 4 passed (49–58 words) | DEVLOG "messages pass a rubric" (D38, PR #89) |
| Checked and counted (slide 13) | 43 writing rules on every message, 28 checks the eval prints for every goal, 46 decisions logged | `deck/src/slides/08-why.tsx`, `COUNTS` |
| Chat agent (slide 10) | up to 8 tool calls a turn; one live turn, "Find casting producers at MrBeast": 29 s, 2 sourced leads ("about thirty seconds") | `MAX_TOOL_CALLS` in `lib/chat.ts`; DEVLOG (chat side panel entry) |
| Step time limits (slide 12) | each step has its own limit, from 8 to 40 s | `timeoutMs` in `lib/steps/*.ts` (profile 8 s … orbit 40 s) |
| Example orbit (slide 3) | 8 people around Maya | `eval/fixtures/demo-phase1.jsonl` (fictional example) |
| Same inputs, same targets | agency goal, warm runs 2 and 3: identical targets and reasons | DEVLOG D41 |
| Namesakes and the surname rule | 0 user-side edges in 9 runs and 14 correct `not_about_a` rejections after D35 | DEVLOG D35 entries |
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run | DEVLOG Sat Dec 5, 11:55 PM (before D38 added one fast call per run) |
| Doctor preflight | 1.5 s on the dev laptop | DEVLOG "demo doctor, warm-up" |
| Tests | **1,422 tests, all passing (Dec 6)**, 112 files | `pnpm test` on main + deck, Dec 6 (`numbers.ts`, `live.tests`) |
| Real users | 1 real run by a teammate, who recognised someone and got a voice vouch. [N more tried, M recognised someone] | this run; fill the bracket only from a measured tally |

## Don't say

- "Running live", "nothing pre-recorded" or "everything is live". Say "a real run, replayed from its saved pages".
- "Booked", or that any brand booked a call. Say the button "opens her Stan page". StanLead itself doesn't book.
- "Proven" links. Say "verified".
- "No invented facts" or any absolute like it. Say "invented claims about her are cut".
- "We keep no emails or phone numbers". Say "we never look up or show anyone's email or phone number".
- "No logins" (on its own), "only what a search engine shows", or "every link is quote-checked". Say "never logs in as you", "LinkedIn is opt-in" (read-only, in her own browser; our server never touches it), and "every public link is quote-checked".
- That her LinkedIn data is proof of anything. It's labelled as hers and never used as proof.
- Anything that demos or promises LinkedIn sync or Smart Scout. Both are experimental.
- "Who you know stays yours".
- A real person's full name, or anything about their job history (who left, who moved). Use their role, or first name plus initial.
- "Media kit", unless you say it is next work.
- 43.3 s without "on our test phone, cached run". Real iMessage timing is unmeasured.
- 39 rejected, 11 verified, or any across-run count other than 215 / 9 / 29.
- "[N] tests", "1000+", or any test count other than 1,422.
- A path recall rate, a reply rate, that anyone accepted, the path scores before the re-pin, or that shared places or memory worked on real data.
- How many guests D42 recovered, how well lead affinity works (untuned), or anything about boosters' accuracy.

Fourth-wall lines ("go ahead, try it", "text it your own goal") are for speaking only. They never go on a slide.
