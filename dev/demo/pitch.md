# Pitch script: StanLead at HackAI 3.0

Rebuilt on the real demo run (Sun Dec 6) and matched to the deck after round 4 (`deck/src/slides/index.ts`: 11 main slides, then 2 backups). Submission is **Sun Dec 6, 4 PM**. Room judging is 4 minutes. The script's content ends at **3:40**: about 1:40 of slides, **1:15 of live demo** after slide 7, about 45 s of slides after it, and **20 s of buffer** for the judge's texts.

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
| `[BACKUP-CREATOR]` | only if a `backup-creator` run is pinned | Q&A |
| `[CHECK]` / `[REHEARSE]` lines | things to confirm at rehearsal | Demo notes |

**Real names on the projector.** The demo run shows real people (the targets at Shopify and Nikolai, who vouched). Before projecting it, either show initials only, or get each named person's consent. If neither is possible, run the demo on `?mock=1` and say the names are illustrative. Out loud, never say a real person's full name or anything about their job history: use their role, or first name plus initial.

**Re-pin values.** The backend fixes merging at 6 AM are followed by a **re-pin** (demo-day-checklist.md). Path scores, which target ranks first and which path is Path 1 can move. They are marked **Lorinda C.** (the first-ranked path's target as pinned now), **Paul N.** and **0.09 and 0.07**. Re-read them from `./scripts/demo.sh show` and the replay after the re-pin.

Then:
- Don't say a number that isn't in [Numbers we can say](#numbers-we-can-say).
- Run the deck in presenter mode. The notes window shows each slide's `notes`; this script is built on them.
- Time the whole thing twice. If it runs long, use the cut order under the table.

**Every line in the live demo is backed by one real run:** `r_dbbaeb5f713f`, pinned with `./scripts/demo.sh pin`. Kenny Ro (our teammate, Waterloo CS/BBA) ran his own goal with his GitHub link, recognised someone in the orbit, and that person vouched by voice on the Path Card.

**Who it's for.** StanLead lets you **reach anyone through people you already know**. It's built for creators, Stan's world. The deck tells the creator story (Kay's brand deal). Our first real user is a student, and the same engine runs both.

**The one-line version:** you give a goal and one link. StanLead's AI researches the people who can say yes and the people around them; code checks every link against a public quote and throws out what it can't verify. You tap who you recognise. It writes the path, what to say and the ask, and makes a Path Card your friend vouches on by voice. For a creator, the card's button opens her Stan page.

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

1. **Proof, not plausibility.** Every link is quote-checked against its source; the rejected count is on screen. "A podcast misspelled his name, so we threw the link out. We don't guess."
2. **It worked for a real person last night.** Kenny recognised a friend near Shopify's product team, and that friend vouched by voice.
3. **It catches stale facts.** It flags a target whose own posts say they may no longer fit. (Say it in general terms; never name the person or the change.)
4. **The judge participates.** They text StanLead from a phone and get a path back.
5. **Recognition, not import.** We never ask for contacts; you recognise people in the orbit.

Voice input and written-for-you messages are not on this list on purpose: everyone has them. On voice, the line is "he sends it himself; his friend's voice vouches."

## Setup (before you start talking)

- Laptop: the deck in presenter mode, on slide 1. The browser behind it.
- Demo host env: **`MEMORY=0`** for the demo (so no "You told StanLead…" pill from rehearsals shows up). [CHECK: demo-day-checklist.md still lists `MEMORY=1` as the default; make it match.]
- Tab 1: `https://[HOST]/?demo=demo`. The pinned saved real run (`./scripts/demo.sh pin`, on the hosted DB). The profile shows Kenny's GitHub link; the goal field holds his goal.
- Tab 2: `https://[HOST]/?mock=1`, the example replay. Last fallback only; say the names are illustrative.
- Nikolai's Path Card link (`/c/zcbf-LQGr0?k=…`, or the re-pinned card's link), open on the second phone, volume up.
- The stage phone for Text StanLead, with the StanLead number on a card ([STANLEAD TEXT ADDRESS]). Default: `/dev/phone` on the sim deploy. Real iMessage only if the BlueBubbles smoke test passed (demo-day-checklist.md).
- Chrome zoom 110%, notifications off.

---

## Full script (4:00, content ends 3:40)

One row per click. "s0" is the slide as it arrives; each later "s" is one click. Step counts come from each slide's `steps:`. Speak to the slide; don't read it. [SPEAKER 1] talks the slides. [SPEAKER 2] drives the demo while [SPEAKER 1] talks.

| Clock | Slide # and click | What's on screen | What to say |
|---|---|---|---|
| 0:00 | **1 Title**, s0 | The mark draws itself: you, a friend at the top, the target. "StanLead" rises in. | "This is StanLead. The mark is the whole idea: you, the person who can say yes, and a friend at the top who connects you." |
| 0:04 | 1, s1 | Lockup. Tagline ends "someone you already know." | "StanLead gets a creator her first brand deal through someone she already knows. AI does the research and writes the ask; code is the referee on every link. It starts from her Stan Store and ends by opening her Stan page." |
| 0:10 | **2 Problem**, s0 | Kay (creator, 40k followers) and Maya (creator partnerships, Glow Recipe). Example label. | "Meet Kay, 40k followers. The person who can say yes is Maya, who runs creator partnerships at the brand." |
| 0:15 | 2, s1 | One cold DM bubble: "Read 9:41". No reply. | "So Kay sends a cold DM. Read at 9:41. No reply." |
| 0:19 | 2, s2 | A warm route through "someone she already knows". | "But Kay already knows Jordan, and Jordan knows Maya. She just can't remember who that is. That's what StanLead finds." |
| 0:24 | **3 How it works**, s0 | 3D orbit, dark. "You don't remember your network. You recognise it." Goal plus `stan.store/kaybeauty`. | "Show someone a face and they know at once. Kay types one goal and her Stan link, and StanLead reads her store." |
| 0:29 | 3, s1 | Part 1, "Pick who you want to reach": 3 targets, "Best fit for the goal". | "Part one: the AI ranks three people who can say yes. Maya is the best fit." |
| 0:33 | 3, s2 | Part 2, "See who can introduce you": rings of people around Maya. | "Part two: the people around her, from public pages." |
| 0:37 | 3, s3 | Jordan glows; she taps him. | "Kay named Jordan when she set her goal, so StanLead checked him first. She taps: I know him." |
| 0:41 | 3, s4 | Part 3, "Get things to talk about": You → Jordan → Maya lights, with the quote and "Found on". | "Part three: the path lights, with a talking point quoted from the page that links them." |
| 0:46 | **4 In her voice**, s0 | "Generic draft": "Hi Jordan," … "Thanks, Kay". | "Here's the ask to Jordan the way a generic tool writes it. It signs off 'Thanks, Kay'. Her own writing never does." |
| 0:51 | 4, s1 | The ask in her voice. "She sends it herself. StanLead never sends anything." | "The AI learns her voice from her Stan page and posts. She sends it herself." |
| 0:55 | 4, s2 | "Opener to Maya · example draft", "1 problem": an invented audience claim flagged. | "Code checks what the draft says about her. This invents who her audience is, so code flags it." |
| 0:59 | 4, s3 | "Passes the checks". "Offers and prices are checked against her store." "4 drafts, 2 test creators, before → after." | "One rewrite. Invented claims about her are cut. On our test creators, all four drafts passed, up from none." |
| 1:04 | **5 Gate**, s0 | "Code decides." One proposed link: Jordan Park and Maya Lee. Example label. | "The AI proposes every link. Code is the referee." |
| 1:09 | 5, s1 | Checks tick: page names Glow Recipe; quote on the page; both full names near it. Verified. | "Is the page about this Maya? Is the quote really there? Both full names close by? Verified." |
| 1:13 | 5, s2 | Alex Chen and Maya Lee. "Only 'Chen'. A surname alone never counts." | "Second proposal. The page only says 'Chen'. Rejected." |
| 1:17 | 5, s3 | "What she sees": the verified link drawn, the reject listed with its reason. | "Rejects are listed, never drawn. That rule came from a real miss in a live run. And we never look up or show anyone's email or phone number." |
| 1:22 | **6 Proof**, s0 | Dark. Squares sort: 29 rejected, 9 verified, 215 pages. | "Four live runs on Dec 6, one per goal. Each square is a link the AI proposed: 29 rejected, 9 verified, from 215 pages." |
| 1:27 | 6, s1 | Only the 9 verified are drawn. | "Only the 9 verified links are drawn. She can trust every line she sees." |
| 1:31 | **7 A real run**, s0 | Dark. "A real run. Real web. Real pages. Every link has a source." | "This is a real run from last night, replayed from its saved pages." |
| 1:35 | 7, s1 (**mandatory**) | "One goal. Three answers." The brief's three parts. | "One goal, three answers: who to reach, who can introduce you, and what to talk about." Switch to Tab 1. |
| 1:40 | **Demo**: input | Tab 1. Kenny's GitHub link; his goal about a PM chat at Shopify. **Find who can say yes**. | "Our teammate Kenny's run. His GitHub link and his goal: a chat with a PM at Shopify." |
| 1:46 | Demo: targets | Three target tabs, each with a source. Click between two. | "Answer one: three Shopify product people, each with a source." Don't comment on any target's job history. |
| 1:54 | Demo: orbit | People drift into rings. Click one source chip: the page opens at the quote. Come back. | "Answer two: the people around them. Click any line, and the page opens at the sentence." |
| 2:04 | Demo: rejected list | Counter: 58 pages · 7 verified · 1 rejected. Click **rejected**. | "58 pages, 7 links verified, 1 thrown out: a podcast misspelled his name. We don't guess." |
| 2:12 | Demo: tap | A product lead's tab; Nikolai G. in the org ring. Click his chip, **press 2 (Know a bit)**, **Find my path · 1 tapped**. | "Kenny looked at this and said: I know Nikolai. Only the people you tap make a path." |
| 2:20 | Demo: results | You → Nikolai → **Lorinda C.**, and You → Nikolai → **Paul N.** Point at the receipt on the Nikolai hop. Open **Things to talk about**, then the ask. | "Answer three: the path, with a receipt. A post from the target's team names Nikolai. Then what to talk about, and the ask. Kenny sends it himself." |
| 2:33 | Demo: Path Card | **Create Path Card**. Hold up the second phone: Nikolai's card. **Play his real vouch.** Ladder at **Vouched**, level **Intro**. | "This is what travels. Nikolai opened it, tapped Intro and recorded this." [play the vouch, about 8 s] If there's a `[REPLY]`, show it. Otherwise say nothing about a reply. Back to the deck by 2:55. |
| 2:55 | **8 Path Card**, s0 | Jordan's phone: intro, mention, advice only, not now. He taps Intro. Example label. | "You just saw a real vouch. Here's what travels. The friend chooses: intro, mention, advice, or not now. Nothing goes out without them." |
| 2:59 | 8, s1 | Jordan's voice note goes into Maya's view, next to the path and Kay's note. | "The voice note goes straight to the brand, next to the path and her note." |
| 3:03 | 8, s2 | "A friend vouches. The brand comes to her." **Book on Kay's Stan page**. | "One button opens Kay's Stan page. Her audience turns into income through someone she already knows." |
| 3:07 | **9 Text StanLead**, s0 | "No app. Text it a goal, get a path back." Example thread; the people list at 23.5 s. "Measured on a test run · simulated phone, cached". | "No app, no login. Text a goal and who you are. On our test phone, cached run, the people come back at 23.5 seconds." |
| 3:12 | 9, s1 | The path, the ask and the Path Card link at 43.3 s; the card opens. | "The path, the ask and the card at 43.3 seconds, same test phone, cached. Your own run is cold, so give it about a minute." Hand a judge the stage phone with [STANLEAD TEXT ADDRESS]. Aloud: "Text it your own goal." |
| 3:17 | **10 Hard to copy**, s0 | "Easy to trust." Three cards: Built on Stan; a trust layer built from live misses; private by design. | "Hard to copy, easy to trust. It's built on Stan, its rules came from live misses, and it's private: nothing to import to get started, no logins, and it never sends for you." |
| 3:24 | 10, s1 | "Checked, and counted." 1,041 tests; 41 writing rules; 28 checks; 35 decisions. | "And it's checked: corrupt one saved page and our eval fails. 1,041 tests, all passing." |
| 3:29 | **11 Close**, s0 | Galaxy. "One engine. Any ask." | "Same engine, any ask: a brand deal, a podcast slot, a collab, a coffee chat." |
| 3:33 | 11, s1 (**mandatory**) | "Next … with her permission." | "Next: the voice Stanley already learned, a Studio clip beside the voice note on the Path Card, and, with her permission, her collaborations through the platforms' creator APIs." |
| 3:38 | 11, s2 | "StanLead. A source for every link. A friend who vouches. Her Stan page, one tap away. Thank you." | "That's StanLead. Thank you." |
| 3:40–4:00 | buffer | Slide 11 holds. | Take questions while the judge's texts arrive. Read the last one aloud when it lands. |

**If the clock runs long:** shorten the demo's orbit and tap lines first, then the slide 3 lines. Never cut slide 7 s1, the rejected list, the vouch, the handover or the close's "Next" line.

**If the run breaks:** Tab 1 is a saved real run, so reload it. If the host is down, use Tab 2 and say the names are illustrative.

## Q&A backup

Not in the 4:00 flow. Jump to these only when a judge asks.

| Slide | Click | What's on screen | What to say |
|---|---|---|---|
| **12 How it's built** (backup) | s0 | Stan link + goal, Web and iMessage, into one Next.js server; cache. | "One Next.js server. A link and a goal come in from the web or by iMessage. Every search, page read and model call is cached, so a run replays exactly." |
| | s1 | Eight steps; "model drafts" and "code checks" bars. | "Eight steps, the second half after her taps. The model works in every step. Code referees six: targets and paths are scored, links quote-checked, messages linted and repaired." |
| | s2 | The gate: verify.ts and messages.lint.ts. | "verify.ts quote-checks every link against its page. messages.lint.ts checks every message for invented claims about her, and for pronoun errors." |
| | s3 | Results stream to the web, Text StanLead and the Path Card. | "Results stream out as they're found. The run keeps going if she leaves, and her taps go back into ranking." |
| **13 Engineering** (backup) | s0–s4 | Doctor; time limits and the fallback chain; the offline eval; `--corrupt` fails on purpose; measured numbers. | "pnpm run doctor checks everything in 1.5 s on the dev laptop. Every step has a time limit. If a run errors, we switch to a saved real run, then a labelled example. The eval fails on any hallucinated link, and when we corrupt a page, it catches it. 1,041 tests in 76 files, all passing. About 60 seconds from goal to people, three to four cents a run, 43.3 seconds by text on a test phone with a cached run." |

### Demo notes (real-run detail behind each beat)

**Input.** [CHECK at rehearsal: the pinned run also has his name and a one-line about (`demo.sh pin` passes `--name` and `--about`). Don't say "he typed nothing else" unless you show D48 live: a run with only the link, where the feed reads "Reading your page… you're Kenny Ro".]

**Targets.** The first target is flagged stale from his own post (`targets[0].stale`, `left_org`; commit 4f37a62). Don't say this on stage: it's a real person's job change. If a judge asks how StanLead handles out-of-date facts, answer in general: "a target's own farewell or new-job post marks them as maybe out of date, and their paths drop down." If the re-pin changes the order, re-check which target ranks first.

**Orbit and rejected list.** Source: run snapshot, `stats` (pagesRead 58, edgesVerified 7, edgesRejected 1); `rejected[0]`: a podcast transcript that misspells the target's name, reason `name_missing`. If a judge asks "why so strict?": the quote must be on the page, both full names close to it (D35: a surname alone never counts), and the page must name the target's company (D30). Across four cold runs it threw out 29 of 38 (slide 6).

**Tap.** Press 2 (Know a bit), not 1: the replay needs closeness 2 to match the recording.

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
| 0:00 | Orbit around Shopify's product people, the counter | "StanLead lets you reach anyone through people you already know. It finds who can say yes, shows the people around them with a checked source for every link, and throws out what it can't verify." |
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
| Checked and counted (slide 10) | 41 writing rules on every message, 28 checks on every saved run, 35 decisions logged | `deck/src/slides/08-why.tsx`, `COUNTS` |
| Same inputs, same targets | agency goal, warm runs 2 and 3: identical targets and reasons | DEVLOG D41 |
| Namesakes and the surname rule | 0 user-side edges in 9 runs and 14 correct `not_about_a` rejections after D35 | DEVLOG D35 entries |
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run | DEVLOG Sat Dec 5, 11:55 PM (before D38 added one fast call per run) |
| Doctor preflight | 1.5 s on the dev laptop | DEVLOG "demo doctor, warm-up" |
| Tests | **1,041 tests, all passing (Dec 6)**, 76 files | `pnpm test` on main + deck, Dec 6 (`numbers.ts`, `live.tests`) |
| Real users | 1 real run by a teammate, who recognised someone and got a voice vouch. [N more tried, M recognised someone] | this run; fill the bracket only from a measured tally |

## Don't say

- "Running live", "nothing pre-recorded" or "everything is live". Say "a real run, replayed from its saved pages".
- "Booked", or that any brand booked a call. Say the button "opens her Stan page". StanLead itself doesn't book.
- "Proven" links. Say "verified".
- "No invented facts" or any absolute like it. Say "invented claims about her are cut".
- "We keep no emails or phone numbers". Say "we never look up or show anyone's email or phone number".
- "No logins, no imports". Say "nothing to import to get started, no logins".
- "Who you know stays yours".
- A real person's full name, or anything about their job history (who left, who moved). Use their role, or first name plus initial.
- "Media kit", unless you say it is next work.
- 43.3 s without "on our test phone, cached run". Real iMessage timing is unmeasured.
- 39 rejected, 11 verified, or any across-run count other than 215 / 9 / 29.
- "[N] tests", "1000+", or any test count other than 1,041.
- A path recall rate, a reply rate, that anyone accepted, the path scores before the re-pin, or that shared places or memory worked on real data.
- How many guests D42 recovered, how well lead affinity works (untuned), or anything about boosters' accuracy.

Fourth-wall lines ("go ahead, try it", "text it your own goal") are for speaking only. They never go on a slide.
