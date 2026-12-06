# Pitch script: StanLead at HackAI 3.0

Rebuilt on the real demo run (Sun Dec 6) and matched to the final animated deck (`deck/src/slides/index.ts`). Submission is **Sun Dec 6, 4 PM**. Room judging is 4 minutes, and this script runs **4:00**: about 1:50 of slides, **1:15 of live demo** after slide 7, then about 1:00 of slides while the judge's texts arrive.

**Two worlds, kept apart.** The slides use only the fictional example (Kay → Jordan → Maya at Glow Recipe). Every example slide says "Example · names are illustrative" on screen. Say "for example" or "say" when you name them. The live demo uses one real run: our teammate Kenny's. Never mix the two names in one sentence.

## Before you rehearse

Fill in every `[BRACKET]`. Each one needs a person.

| Bracket | What it needs | Where |
|---|---|---|
| `[HOST]` | the hosted URL | Setup |
| `[STANLEAD TEXT ADDRESS]` | the StanLead number (or Apple ID email), written on a card | Setup, demo handover |
| `[REPLY]` | a real reply from Leonice or Paul by Sun 2 PM. If none, say nothing about a reply | demo, Path Card beat |
| `[REAL IMESSAGE TIME]` | Text StanLead over real iMessage, only if the BlueBubbles smoke test passed | slide 9, Numbers |
| `[SPEAKER 1]`, `[SPEAKER 2]` | who talks and who drives | Full script |
| `[N more tried, M recognised someone]` | a measured tally of real users | Numbers |
| `[BACKUP-CREATOR]` | only if a `backup-creator` run is pinned | Q&A |
| `[CHECK]` / `[REHEARSE]` lines | things to confirm at rehearsal | demo notes |

**Re-pin values.** The backend fixes merging at 6 AM are followed by a **re-pin** (demo-day-checklist.md). Path scores, which target ranks first and which path is Path 1 can move. They are marked **Leonice Cheung** (Leonice Cheung in the run as pinned now), **Paul Nuschke** (Paul Nuschke) and **0.09 and 0.07**. Re-read them from `./scripts/demo.sh show` and the replay after the re-pin, then fill them in.

Then:
- Don't say a number that isn't in [Numbers we can say](#numbers-we-can-say).
- Run the deck in presenter mode. The notes window shows each slide's `notes`; the script below is built on them.
- Time the whole thing twice. If it runs long, use the cut order under the table.

**Every line in the live demo is backed by one real run:** `r_dbbaeb5f713f`, pinned with `./scripts/demo.sh pin`. Our teammate Kenny Wu (Waterloo CS/BBA) ran his own goal with his GitHub link, recognised someone in the orbit, and that person vouched by voice on the Path Card.

**Who it's for.** StanLead lets you **reach anyone through people you already know**. It's built for creators, Stan's world. The deck tells the creator story (Kay's brand deal). Our first real user is a student, and the same engine runs both.

**The one-line version:** you give a goal and one link. StanLead finds the people who can say yes and the people around them, each link backed by a public quote that code checks, and throws out what it can't prove. You tap who you recognise. It writes the path, what to say and the ask, and makes a Path Card your friend vouches on by voice. For a creator, the brand then opens her Stan page to book.

**The real run, in numbers** (source: the run's snapshot, `sqlite3 data/bridge.db "select snapshot from runs where id='r_dbbaeb5f713f'"`):

| What | In the run |
|---|---|
| Input | profile: GitHub `github.com/itsmarsss`; goal "Get a 20-minute chat with a product manager at Shopify about breaking into PM" (the pinned run also has his name and a one-line about: `demo.sh` passes `--name` and `--about`) |
| Targets (fit) | Cole Atkinson (0.85, **stale**: his own farewell post, Apr 27 2026, says he left Shopify), Leonice Cheung (0.75, PM, Talent), Paul Nuschke (0.60, Senior Product Lead, Shopify Flow) |
| Orbit | 10 people; **58 pages read, 7 links verified, 1 rejected** |
| The rejected link | the Shopify Flow podcast transcript spells him "Paul Nushka": `name_missing`, thrown out |
| Recognised | **Nicolas Grasset**, in Paul's org ring, tapped **Know a bit** (closeness 2) |
| Paths | You → Nicolas → Leonice, You → Nicolas → Paul (Cole's paths drop below: stale) |
| Receipt on the Nicolas hop | A post Paul shared (original author Eytan Seidman) names Nicolas on the Shopify Foundations team: "Work with Nicolas Grasset on our analytics product…" |
| Path Card | `zcbf-LQGr0` on the Leonice path, Nicolas's recorded voice vouch, level **Intro**, not yet accepted |

---

## What makes us different (say these, in this order, if nothing else lands)

1. **Proof, not plausibility.** Every link is quote-checked against its source; the rejected count is on screen. "The podcast spelled him 'Paul Nushka', so we threw the link out. We don't guess."
2. **It worked for a real person last night.** Kenny recognised Nicolas, and Nicolas vouched by voice.
3. **It catches stale facts.** Cole was the best fit on paper; his own farewell post says he left. StanLead flagged him.
4. **The judge participates.** They text StanLead from a phone and get a path back.
5. **Recognition, not import.** We never ask for contacts; you recognise people in the orbit.

Voice input and written-for-you messages are not on this list on purpose: everyone has them. On voice, the line is "he sends it himself; his friend's voice vouches."

## Setup (before you start talking)

- Laptop: the deck in presenter mode, on slide 1. The browser behind it.
- Tab 1: `https://[HOST]/?demo=demo`. The pinned saved real run (`./scripts/demo.sh pin`, on the hosted DB). The profile shows Kenny's GitHub link; the goal field holds his goal. Because this is a saved real run, say so: "this is a saved real run".
- Tab 2: `https://[HOST]/?mock=1`, the example replay. Last fallback only; say the names are illustrative.
- Nicolas's Path Card link (`/c/zcbf-LQGr0?k=…`, or the re-pinned card's link), open on the second phone, volume up.
- The stage phone for Text StanLead, with the StanLead number on a card ([STANLEAD TEXT ADDRESS]). Default: `/dev/phone` on the sim deploy. Real iMessage only if the BlueBubbles smoke test passed (demo-day-checklist.md).
- Chrome zoom 110%, notifications off.

---

## Full script (4:00)

One row per click. "s0" is the slide as it arrives; each later "s" is one click. Speak to the slide; don't read it. [SPEAKER 1] talks the slides. [SPEAKER 2] drives the demo while [SPEAKER 1] talks, then hands over the phone.

| Clock | Slide # and click | What's on screen | What to say |
|---|---|---|---|
| 0:00 | **1 Title**, s0 | The 3D mark draws itself: you, a friend at the top, the target. "StanLead" rises in. | "This is StanLead. The mark is the whole idea: you on the left, the person who can say yes on the right, and a friend at the top who connects you." |
| 0:07 | 1, s1 | Mark and wordmark lock up. Tagline ends "someone you already know." HackAI 3.0 · Toronto · Built on Stan. | "StanLead lets you reach anyone through people you already know. We built it on Stan, for creators: it starts from her Stan Store and ends with the brand opening her Stan page to book." |
| 0:15 | **2 Problem**, s0 | "The problem." You (creator · 40k followers) and the partnerships lead at the brand. | "Say a creator with 40k followers wants her first brand deal. The person who can say yes is the partnerships lead." |
| 0:20 | 2, s1 | The cold DM route breaks: an X, a pile of unread DMs. | "So she sends a cold DM. Seen, no reply. Cold outreach mostly goes nowhere." |
| 0:25 | 2, s2 | A warm route through a friend. "She just can't remember who." | "But she almost certainly knows someone who knows that lead. A warm intro gets answered. She just can't remember who. That's what StanLead finds." |
| 0:32 | **3 How it works**, s0 | 3D orbit, dark. "You don't remember your network. You recognise it." Goal plus `stan.store/kaybeauty`, "Reading…" then "✓ Read". Example label. | "Ask anyone who they know at a brand: they go blank. Show them a face and they know at once. Say Kay types one goal and her Stan link. StanLead reads her store." |
| 0:40 | 3, s1 | Part 1, "Pick who you want to reach": 3 targets, Maya Lee picked. | "Part one of the brief: three people who can actually say yes." |
| 0:45 | 3, s2 | Part 2, "See who can introduce you": rings of people around Maya, each with a source. | "Part two: the people around her, from public pages. Inner ring is linked to her on a page. Outer ring works at the brand." |
| 0:51 | 3, s3 | Jordan glows; she taps him: known. | "Kay mentioned Jordan when she set her goal, so StanLead checked him first. She recognises him and taps." |
| 0:56 | 3, s4 | Part 3, "Get things to talk about": You → Jordan → Maya lights, with the quote and "✓ found on". | "Part three: the path lights, with a talking point quoted from the page that proves they know each other." |
| 1:01 | **4 In her voice**, s0 | "Things to talk about" for Maya Lee, each with a source link. | "For each target, two real things to bring up, each linked to its page." |
| 1:05 | 4, s1 | The ask to Jordan. "Thanks, Kay" struck: "she never signs off". "She sends it herself; StanLead never sends anything." | "This is the ask to her friend. A generic tool signs off 'Thanks, Kay'. StanLead learns from her own Stan page and posts, so it doesn't. She sends it herself." |
| 1:11 | 4, s2 | "Opener to Maya · example draft", "✕ 1 problem": an invented audience claim flagged. | "And code keeps the model honest. This draft invents who her audience is. That phrase is on none of her pages, so code flags it." |
| 1:16 | 4, s3 | Rewritten: "✓ passes every check". "No invented facts, only her real offers and prices." | "One rewrite, checked again. If it still invents, code cuts the sentence." |
| 1:20 | **5 Gate**, s0 | "The model proposes. Code decides." One proposed link: Jordan Park and Maya Lee, with its page. Example label. | "The model does the finding. Code decides what you see. Here's one link the model proposed." |
| 1:24 | 5, s1 | Checks tick: page names Glow Recipe; quote on the page; both full names near it. Verified. | "Is the page about this Maya? It names her company. Is the quote on the page? Are both full names within 600 characters? Yes. Verified." |
| 1:29 | 5, s2 | Alex Chen and Maya Lee: the page only says "Chen". "Now rejected: a surname alone never counts." | "Second proposal. The page only says 'Chen'. A surname alone never counts. Rejected." |
| 1:33 | 5, s3 | Verified link on the map; the reject listed with its reason. | "That rule came from a real miss: a live run once tied a namesake to a public figure through a stray surname. And we keep no emails or phone numbers." |
| 1:37 | **6 Proof**, s0 | Dark. "Only proven links reach her." | "That was one example. The guarantee: only links that pass every check reach you." |
| 1:40 | 6, s1 | "Four live runs · Dec 6". Squares sort: 9 verified, 29 rejected, 215 pages read. | "Four live runs, one per goal. Each square is a link the model proposed. 9 proven, 29 rejected, from 215 pages." |
| 1:45 | 6, s2 | The rejected squares stay off the map. | "Rejects are never drawn. You see the count and the reasons." |
| 1:48 | **7 Live**, s0 | Dark. "StanLead on the real web. Real web. Real pages. Every link has a source." | "Now a real run. Real pages, every link with a source." Switch to Tab 1. |
| 1:50 | 7, s1 (optional; skip if you've already switched) | "One goal. Three answers." The brief's three parts. | "One goal, three answers: who to reach, who can introduce you, what to say." |
| 1:50 | **Demo**: input | Tab 1. Kenny's GitHub link in the profile; his goal: "Get a 20-minute chat with a product manager at Shopify about breaking into PM". Click **Find who can say yes**. | "This is a saved real run, from our teammate Kenny last night. His GitHub link and his goal." |
| 1:55 | Demo: targets and the stale catch | Three target tabs: Cole Atkinson, Leonice Cheung, Paul Nuschke. Click between two tabs. On Cole's tab, point at his farewell post. | "Three Shopify product people who can say yes. Cole fit best on paper, but his own farewell post says he left in April. StanLead caught it and moved him down." |
| 2:07 | Demo: orbit | People drift into rings. Click one source chip: the page opens with the quote highlighted. Come back. | "The people around them. Every line has a source: click it, the page opens at the sentence." |
| 2:17 | Demo: rejected list | The counter under **Find my path**: 58 pages · 7 verified · 1 rejected. Click **rejected**. | "58 pages, 7 links kept, 1 thrown out. The podcast spelled him 'Paul Nushka'. We don't guess." |
| 2:25 | Demo: tap | Paul's tab; Nicolas Grasset in the org ring. Click his chip, **press 2 (Know a bit)**, click **Find my path · 1 tapped**. | "Kenny looked at this and said: I know Nicolas. Only the people you tap make a path." |
| 2:32 | Demo: results | You → Nicolas → **Leonice Cheung** and You → Nicolas → **Paul Nuschke**. Point at the receipt on the Nicolas hop. Open **Things to talk about**, then the ask to Nicolas. | "Who can say yes: Leonice. Who can introduce you: Nicolas. The proof: a post Paul shared names Nicolas on the Shopify Foundations team. Then what to say, and the ask. Kenny sends it himself. StanLead never sends anything." |
| 2:45 | Demo: voice flip (optional; only if [CHECK] passes) | **Your voice** / **Generic** toggle on the ask. One flip and back. | "Written from his own writing. Generic puts the template back." Skip this row by default. |
| 2:45 | Demo: Path Card | Click **Create Path Card**. Hold up the second phone: Nicolas's card. **Play Nicolas's real vouch.** Ladder at **Vouched**, level **Intro**. Not Accepted. | "This is what travels. Nicolas opened it, tapped Intro and recorded this." [play the vouch] If there is a `[REPLY]`, show it: "And this is the reply." Otherwise don't mention a reply. |
| 2:58 | Demo: Text StanLead handover | Hand a judge the stage phone, with [STANLEAD TEXT ADDRESS] on a card. Go back to the deck. | Aloud: "Go ahead, try it. Text it your own goal. Say 'skip' if it asks who you know." If they freeze: "[e.g. I want to get my band on a local festival lineup]". |
| 3:05 | **8 Path Card**, s0 | "What travels." "Found · the Path Card": Kay → Jordan → Maya, a receipt on every hop. Example label. | "Back to the example. The Path Card is one link she sends to a friend. The path, with a receipt on every hop. It starts at Found." |
| 3:09 | 8, s1 | Jordan "tapped Intro." Confirmed. | "The friend chooses: intro, mention, advice only, or not now. Nothing goes out without them. Intro. Confirmed." |
| 3:13 | 8, s2 | "Vouched in their own voice." | "Then they vouch by voice, like Nicolas did. A brand can't get that from a cold pitch." |
| 3:17 | 8, s3 | Flip to Maya's view. **Book a call with Kay** turns into "Opening Kay's Stan page…". Accepted. Headline: "A friend vouches. The brand books a call." | "This is what the brand sees: the path, the voice, her note, and one button that opens Kay's Stan page to book. Her audience turns into income through someone she already knows." |
| 3:24 | **9 Text StanLead**, s0 | Dark. "No app. Text it a goal, get a path back." An example thread; the clock reaches the people list at 23.5 s. "simulated phone · cached run". | "That's what the judge is doing now. No app, no login. On our test phone, cached run, the people list comes back at 23.5 seconds." |
| 3:30 | 9, s1 | The path, the ask and the Path Card link land at 43.3 s. | "The path, the ask and the Path Card link at 43.3 seconds, on our test phone, cached run." Only if the smoke test passed: "Over real iMessage, [REAL IMESSAGE TIME]." |
| 3:34 | **10 How it's built**, s0 | "Under the hood." Stan link + goal, Web and iMessage, into one Next.js server. | "One Next.js server. A link and a goal come in from the web or by text." |
| 3:37 | 10, s1 | Eight steps. "Model drafts" and mint "code checks" bars; verify.ts. | "Eight steps. The model drafts. The mint bars are where code checks it: every link through verify.ts, every message linted." |
| 3:42 | 10, s2 | One SQLite cache; "cached runs replay". | "One cache under every call, so runs replay exactly." |
| 3:45 | 10, s3 | Results stream to the web, Text StanLead and the Path Card. | "Results stream out as they're found, and your taps go straight back into ranking." |
| 3:48 | **11 Hard to copy, easy to trust**, s0 | "Hard to copy. Easy to trust." | "Anyone can wire a model to a search box. The hard part is making it safe to use." |
| 3:50 | 11, s1 | "A trust layer built from real failures." | "Every rule came from a live miss, and each is now a check in code." |
| 3:52 | 11, s2 | "An audit that proves it." 1,041 tests passing; corrupted page fails. | "A separate checker re-derives every link. We corrupt a page on purpose and it has to fail. 1,041 tests, all passing." |
| 3:54 | 11, s3 | "Private by design." Nothing to import, no logins, never sends for you. | "No logins, no imports, and it never sends for you." |
| 3:55 | 11, s4 | "Built on Stan." | "And it's built on Stan: her store, her bio, her booking page." |
| 3:56 | **12 Close**, s0 | Galaxy: "One engine, any ask." | "Not one orbit: any ask. A PM chat for a student, a brand deal for a creator." |
| 3:58 | 12, s1 | "NEXT … with her permission." | Said as next work: "Next, with her permission, her collaborations through the platforms' creator APIs." Skip if over time. |
| 3:59 | 12, s2 | "StanLead. A source for every link. A friend who vouches. A call on her Stan page. Thank you." | "That's StanLead. Thank you." Take questions while the judge's texts arrive. Read the last one aloud when it lands. |
| Q&A | **13 Engineering** (backup), s0–s4 | Doctor; time limits and the fallback chain; the offline eval; `--corrupt` fails on purpose; measured numbers. | Only if asked. "pnpm run doctor checks everything in 1.5 s on the dev laptop. Every step has a time limit. If live breaks, we use a saved real run, then a labelled example. The eval fails on any hallucinated link, and when we corrupt a page, it catches it. 1,041 tests in 76 files, all passing. About 60 seconds from goal to people, three to four cents a run." |

**If the clock runs long:** cut 7 s1, 12 s1 and the stale-catch line, in that order. Never cut the rejected list, the vouch or the handover.

**If the run breaks:** Tab 1 is already the saved real run, so reload it. If the host is down, use Tab 2 and say the names are illustrative. Never call a replay live.

### Demo notes (real-run detail behind each beat)

**Input.** [CHECK at rehearsal: the pinned run also has his name and a one-line about (`demo.sh pin` passes `--name` and `--about`). Don't say "he typed nothing else" unless you show D48 live: a run with only the link, where the feed reads "Reading your page… you're Kenny Wu".]

**Targets and the stale catch.** Source: run snapshot, `targets[0].stale` (`left_org`, "Farewell post says he left Shopify…", hook dated 2026-04-27); DEVLOG "a target's own farewell or new-job post marks them stale" (4f37a62). [CHECK at rehearsal: the web target tab may not render "may no longer fit" yet (PRODUCT-NOTES §10; only `/dev/lab` shows `stale`). If it doesn't, point at the results instead, where Cole has no path above **Leonice Cheung**, and say the same line.] If the re-pin changes the order, keep the line about Cole and update which target you point at next.

**Orbit and rejected list.** Source: run snapshot, `stats` (pagesRead 58, edgesVerified 7, edgesRejected 1); `rejected[0]`: the unofficialshopifypodcast.com transcript, "…Paul Nushka, and uh Shopify merchant…", reason `name_missing`. If a judge asks "why so strict?": the quote must be on the page, both full names close to it (D35: a surname alone never counts), and the page must name the target's company (D30). Across four cold runs it threw out 29 of 38 (slide 6).

**Tap.** Press 2 (Know a bit), not 1: the replay needs closeness 2 to match the recording.

**Results.** Source: run snapshot, `paths[0].orgEvidence`: a LinkedIn post Paul Nuschke reshared (original author Eytan Seidman; Paul's own words: "Come join the wider team that I'm part of"), "Work with Nicolas Grasset on our analytics product…"; `messages["p_nicolas-grasset_leonice-cheung"]` (talking points: the Dec 2018 Shopify Hack Days cover-letter workshop with Waterloo partners, and two more, each with a source). **0.09 and 0.07**: don't read scores aloud; if a judge asks, read them off the screen after the re-pin. The weakest link on screen is "both at Shopify, a large organisation": say so if asked. It's honest.

**Voice flip.** [CHECK at rehearsal: the toggle only differs if step 1 found writing samples on his links. If the debug overlay says "No writing samples from your links", both tabs read the same: skip the row.]

**Path Card.** Source: `cards` row `zcbf-LQGr0` (status `vouched`), `vouches` row (level `intro`, audio recorded). **Don't claim a reply or an acceptance.** The card is vouched, not accepted. After the re-pin, the card id changes only if the path changes; [CHECK the card opens with the vouch from the re-pinned run's results]. Vouch text (Text StanLead runs only): the demo run was started on the web, so a vouch sends no text. If you rehearse a Text StanLead run instead, the vouch texts the presenter's phone at once ("Nicolas just vouched for you (intro). Send Leonice this: …/c/{id}"): keep the phone unmuted. Each level texts once per card, so rehearse on a copy or vouch at another level first and flip to Intro live.

**Text StanLead, measured on our test phone (sim), cached run:**

| After the first text | What arrives |
|---|---|
| 0 s | "On it. Who are you…" |
| 3 s | after their one-line profile: "Looking for who can say yes…" |
| 23.5 s | a numbered list of people near the target, plus a "Prefer tapping?" link |
| ~30 s | they reply "1": "Got it: [name]. Finding your best path…" |
| 43.3 s | the path, things to talk about, the forward-ready ask, the Path Card link |

Source: `/tmp/live2-report.md`, "Text Bridge" (the product's old name): run `r_9fb6b0dfbcc0`, `MESSAGING=sim`, warm cache; cold is about +10 s. It was measured before the "Anyone you already know?" question; tell the judge "skip" is fine. If the BlueBubbles smoke test didn't pass, run the judge's turn on `/dev/phone`, say "this is our test phone", and don't say "iMessage". Don't warm the judge's goal.

**Q&A, creators.** If a judge asks what's next for creators: "next, the Path Card could work as her media kit, with Book a call on her Stan page; and with her permission, StanLead reads her collaborations through the platforms' creator APIs, never by logging in as her." Say "next", never "we have". [BACKUP-CREATOR: only if a `backup-creator` run is pinned, open `/?demo=backup-creator` and say "this is a pinned creator run".]

**Cut from earlier drafts:** a real-run hook before the title (the deck has no real-run slide; Kenny's ask and vouch now land in the demo), the names-field beat (no UI field yet), shared places (the real run has no `place.shared`), and "StanLead remembers". StanLead remembers comes back only as [REHEARSE: a second goal from the same GitHub link whose orbit brings Nicolas back with "You told StanLead you know Nicolas Grasset"; replays drop memory suggestions (D40), so it must be a live run. Cut unless it works twice in rehearsal.]

---

## 60-second cut

For the final Build in Public video, a hallway, or a finalist stage that runs short.

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Phone: Nicolas's Path Card, the ask | "Last night our teammate Kenny reached Shopify's product team through someone he already knew. Here's the ask and the vouch." |
| 0:08 | Input: GitHub link + goal; **Find who can say yes** | "StanLead lets you reach anyone through people you already know. His GitHub and a goal." |
| 0:15 | Target tabs; Cole's farewell post | "Three people who can say yes. Cole fit best, but his own post says he left. StanLead caught it." |
| 0:24 | Orbit; source chip; **rejected** | "58 pages, 7 links kept, 1 thrown out: the podcast spelled him 'Paul Nushka'. We don't guess." |
| 0:33 | Tap Nicolas, **Know a bit**, **Find my path** | "He doesn't remember his network. He recognises it." |
| 0:40 | Results: path, receipt, messages | "Who can say yes, who can introduce you, what to say. He sends it himself." |
| 0:48 | Phone: Nicolas's vouch plays | "And his friend vouches by voice. For a creator, the same engine runs a brand deal, and the brand opens her Stan page to book." |

## 30-second cut

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Orbit around Shopify's product people, the counter | "StanLead lets you reach anyone through people you already know. It finds who can say yes, shows the people around them with a checked source for every link, and throws out what it can't prove." |
| 0:12 | Tap Nicolas → results | "Our teammate Kenny recognised Nicolas. StanLead wrote the path and the ask." |
| 0:21 | Phone: Nicolas's vouch plays | "And Nicolas vouched by voice. Built for creators, first used by a student." |

---

## Numbers we can say

Only these. Each one is measured, and the source is given. The deck reads its numbers from `deck/src/content/numbers.ts`.

| Say | Number | Source |
|---|---|---|
| This run's honesty counter (demo) | **58** pages read, **7** links verified, **1** rejected | run `r_dbbaeb5f713f`, snapshot `stats`; re-check after the re-pin |
| The one rejected link | the podcast transcript spells him "Paul Nushka" (`name_missing`) | snapshot `rejected[0]` |
| The stale catch | Cole Atkinson, fit 0.85, flagged `left_org` from his own farewell post (Apr 27 2026) | snapshot `targets[0].stale`; commit 4f37a62 |
| Targets in this run | 3 Shopify product people in 25 s; 10 people around them | DEVLOG "first real recognition test" |
| Across runs (slide 6) | 4 cold first runs, one per goal (round four, after all fixes, Dec 6): **215** pages read, **9** verified (all distinct pairs), **29** rejected. 29 of 38 proposed links thrown out, about 3 of every 4 | `/tmp/live4-report.md`, "Pitch numbers". This is the only source for across-run counts. Don't quote the counts in `/tmp/live2-report.md`: they come from earlier runs, before the D43 de-duplication |
| Live testing | several live rounds overnight | DEVLOG (round numbering differs between entries: don't give a count) |
| Time from goal to people | median about 60 s, with 4 runs at once | `/tmp/live2-report.md`. Used only for this timing |
| Text StanLead end to end | 43.3 s from first text to Path Card link. Always say "on our test phone, cached run". Cold is about +10 s | `/tmp/live2-report.md`, "Text Bridge" (run `r_9fb6b0dfbcc0`, sim) |
| Text StanLead over real iMessage | [REAL IMESSAGE TIME] | **BlueBubbles smoke test 3, not measured yet** |
| Messages got shorter and passed the rubric | before: 4 of 4 drafts failed (openers 91–114 words); after: 4 of 4 passed, openers 49–58 words | DEVLOG "messages pass a rubric" (D38, PR #89), test creators |
| Same inputs, same targets | agency goal, warm runs 2 and 3: identical targets and reasons | DEVLOG D41 |
| Namesakes and the surname rule | 0 user-side edges in 9 runs and 14 correct `not_about_a` rejections after D35 | DEVLOG D35 entries |
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run | DEVLOG Sat Dec 5, 11:55 PM (before D38 added one fast call per run) |
| Doctor preflight | 1.5 s on the dev laptop | DEVLOG "demo doctor, warm-up" |
| Tests | **1,041 tests, all passing (Dec 6)**, 76 files | `pnpm test` on main + deck, Dec 6 (`numbers.ts`, `live.tests`) |
| Real users | 1 real run by a teammate, who recognised someone and got a voice vouch. [N more tried, M recognised someone] | this run; fill the bracket only from a measured tally |

## Don't say

- "Nothing pre-recorded" or "everything is live". The demo is a saved real run: say "this is a saved real run".
- "Booked", or that any brand booked a call. Say the brand "opens Kay's Stan page to book". StanLead itself doesn't book.
- "Media kit", unless you say it is next work.
- 43.3 s without "on our test phone, cached run". Real iMessage timing is unmeasured.
- 39 rejected, 11 verified, or any across-run count other than 215 / 9 / 29.
- "[N] tests", "1000+", or any test count other than 1,041.
- A path recall rate, a reply rate, that anyone accepted, the path scores before the re-pin, or that shared places or memory worked on real data.
- How many guests D42 recovered, how well lead affinity works (untuned), or anything about boosters' accuracy.
- Real people's names from the run in public posts without their OK.

Fourth-wall lines ("go ahead, try it", "text it your own goal") are for speaking only. They never go on a slide.
