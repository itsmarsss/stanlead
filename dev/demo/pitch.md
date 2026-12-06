# Pitch script: StanLead at HackAI 3.0

Rebuilt on the real demo run (Sun Dec 6). Submission is **Sun Dec 6, 4 PM**; room judging is 4 minutes. This script runs **3:00**. The minute left over is for the judge's own text to StanLead (the Text StanLead beat starts it at 2:15, and its replies land during the close and the first questions).

**Every line on stage is backed by one real run:** `r_dbbaeb5f713f`, pinned with `./scripts/demo.sh pin`. Our teammate Kenny Ro (Waterloo CS/BBA) ran his own goal with his GitHub link, recognised someone in the orbit, and that person vouched by voice on the Path Card. Don't say a number that isn't in [Numbers we can say](#numbers-we-can-say).

**`[BRACKETS]` that may change:** the backend fixes merging at 6 AM are followed by a **re-pin** (demo-day-checklist.md). Path scores, which target ranks first and which path is Path 1 can move. They are marked **[PATH 1 TARGET]** (Lorinda Chaney in the run as pinned now), **[PATH 2 TARGET]** (Paul Neuhart) and **[PATH SCORES]**. Re-read them from `./scripts/demo.sh show` and the replay after the re-pin, then fill them in.

**Who it's for.** StanLead lets you **reach anyone through people you already know**. It's built for creators, Stan's world: our first real user is a student, and the same engine runs a creator's brand deal. The creator use case is one moment in the close ("for creators"), not the story of the demo.

**The one-line version:** you give a goal and one link; StanLead finds the people who can say yes and the people around them, each link backed by a public quote that code checks, and throws out what it can't prove; you tap who you recognise; it writes the path, what to say and the ask, and makes a Path Card your friend vouches on by voice.

**The real run, in numbers** (source: the run's snapshot, `sqlite3 data/bridge.db "select snapshot from runs where id='r_dbbaeb5f713f'"`):

| What | In the run |
|---|---|
| Input | profile: GitHub `github.com/itsmarsss`; goal "Get a 20-minute chat with a product manager at Shopify about breaking into PM" (the pinned run also has his name and a one-line about: `demo.sh` passes `--name` and `--about`) |
| Targets (fit) | Cole Ashworth (0.85, **stale**: his own farewell post, Apr 27 2026, says he left Shopify), Lorinda Chaney (0.75, PM, Talent), Paul Neuhart (0.60, Senior Product Lead, Shopify Flow) |
| Orbit | 10 people; **58 pages read, 7 links verified, 1 rejected** |
| The rejected link | the Shopify Flow podcast transcript spells him "Paul Nuhort": `name_missing`, thrown out |
| Recognised | **Nikolai Garnett**, in Paul's org ring, tapped **Know a bit** (closeness 2) |
| Paths | You → Nikolai → Lorinda, You → Nikolai → Paul (Cole's paths drop below: stale) |
| Receipt on the Nikolai hop | A post Paul shared (original author Ethan Seldner) names Nikolai on the Shopify Foundations team: "Work with Nikolai Garnett on our analytics product…" |
| Path Card | `zcbf-LQGr0` on the Lorinda path, Nikolai's recorded voice vouch, level **Intro**, not yet accepted |

---

## What makes us different (say these, in this order, if nothing else lands)

1. **Proof, not plausibility.** Every link is quote-checked against its source; the rejected count is on screen. "The podcast spelled him 'Paul Nuhort', so we threw the link out. We don't guess."
2. **It worked for a real person last night.** Kenny recognised Nikolai, and Nikolai vouched by voice.
3. **It catches stale facts.** Cole was the best fit on paper; his own farewell post says he left. StanLead flagged him.
4. **The judge participates.** They text StanLead from their own phone and get a path back.
5. **Recognition, not import.** We never ask for contacts; you recognise people in the orbit.

Voice input and written-for-you messages are not on this list on purpose: everyone has them. On voice, the line is "he sends it himself; his friend's voice vouches."

## Setup (before you start talking)

- Tab 1: `https://[HOST]/?demo=demo`. The pinned run (`./scripts/demo.sh pin`, on the hosted DB). The profile shows Kenny's GitHub link, the goal field holds his goal.
- Tab 2: Nikolai's Path Card link (`/c/zcbf-LQGr0?k=…`, or the re-pinned card's link), open on the stage phone, volume up.
- The judge's phone or the stage phone for Text StanLead: the StanLead number on a card ([STANLEAD TEXT ADDRESS]). Default: `/dev/phone` on the sim deploy. Real iMessage only if the BlueBubbles smoke test passed (demo-day-checklist.md).
- Chrome zoom 110%, notifications off.

---

## Full script (3:00)

| Clock | Beat | Who |
|---|---|---|
| 0:00 | Hook: Kenny's real ask and Nikolai's vouch | [SPEAKER 1] |
| 0:15 | Reach anyone through people you already know | [SPEAKER 1] |
| 0:30 | Input: his GitHub link and the goal | [SPEAKER 2] drives, [SPEAKER 1] talks |
| 0:40 | Targets, and the stale catch (Cole left Shopify) | |
| 1:00 | Orbit and honesty: 58 pages, 7 kept, 1 thrown out ("Paul Nuhort") | |
| 1:20 | Know-tap: Nikolai, **Know a bit** (press 2) | |
| 1:30 | Results: the three parts named, receipt on the hop, messages | |
| 1:55 | Path Card: play Nikolai's real vouch | |
| 2:15 | Text StanLead: a judge texts it | [SPEAKER 2] hands over the phone |
| 2:40 | Close: for creators, the across-runs line, next | [SPEAKER 1] |

### 0:00 · Hook (15 s)

**Screen:** the stage phone on Nikolai's Path Card: the ask, and the vouch marked **Intro**. Don't play the audio yet; it plays at 1:55.

> "Last night our teammate Kenny ran his own goal, recognised Nikolai near Shopify's product team, and Nikolai vouched by voice. Here's the ask and the vouch."

**Don't claim a reply.** The card is vouched, not accepted. If Lorinda or Paul has replied by Sun 2 PM, [REPLY: say so and show it; otherwise leave this line as is].

### 0:15 · Reach anyone through people you already know (15 s)

**Screen:** Tab 1, the input with Kenny's GitHub link.

> "StanLead lets you reach anyone through people you already know. We built it for creators; our first real user is a student, and the same engine runs a creator's brand deal. Cold messages get ignored. You probably know someone who knows the person, you just can't remember who. The web says little about your friendships and a lot about their side: team pages, podcasts, posts. So we research their side and let you *recognise* names instead of recalling them."

### 0:30 · Demo: input (10 s)

**Screen:** the profile row shows Kenny's GitHub link; the goal field.

**Clicks:**
1. Point at the GitHub link.
2. Point at (or type) the goal: "Get a 20-minute chat with a product manager at Shopify about breaking into PM".
3. Click **Find who can say yes**.

> "His GitHub link and his goal. That's it."

[CHECK at rehearsal: the pinned run also has his name and a one-line about (`demo.sh pin` passes `--name` and `--about`). Don't say "he typed nothing else" unless you show D48 live: a run with only the link, where the feed reads "Reading your page… you're Kenny Ro". If you do, add: "StanLead reads his name off the page."]

### 0:40 · Demo: targets and the stale catch (20 s)

**Screen:** three target tabs: Cole Ashworth, Lorinda Chaney, Paul Neuhart, each with a source.

**Clicks:**
1. Point at the tabs: "three people at Shopify who can say yes".
2. Click between two tabs (make the *pick* visible: it's the prompt's first part).
3. On Cole's tab, point at the stale flag / his farewell post as the source.

> "Part one: who can say yes. Three Shopify product people, each with a source. Cole was the best fit on paper, but his own farewell post says he left Shopify in April. StanLead caught it and moved him down. Nobody told it to look."

Source: run snapshot, `targets[0].stale` (`left_org`, "Farewell post says he left Shopify…", hook dated 2026-04-27); DEVLOG "a target's own farewell or new-job post marks them stale" (4f37a62). **[CHECK at rehearsal: the web target tab may not render "may no longer fit" yet (PRODUCT-NOTES §10; only `/dev/lab` shows `stale`). If it doesn't, point at the results instead, where Cole has no path above [PATH 1 TARGET], and say the same line.]** **[PATH 1 TARGET]**: if the re-pin changes the order, keep the line about Cole and update which target you point at next.

### 1:00 · Demo: orbit and honesty (20 s)

**Screen:** people drift into rings around each target; the counter under **Find my path**: "pages read · links verified · rejected".

**Clicks:**
1. Click one person's source chip. The page opens with the quote highlighted. Come back.
2. Click the **rejected** number. The one thrown-out link opens.

> "Part two starts here: the people around them. Every line has a source: click it, the page opens at the sentence. 58 pages read, 7 links kept, 1 thrown out: the podcast spelled him 'Paul Nuhort'. We don't guess."

Source: run snapshot, `stats` (pagesRead 58, edgesVerified 7, edgesRejected 1); `rejected[0]`: the unofficialshopifypodcast.com transcript, "…Paul Nuhort, and uh Shopify merchant…", reason `name_missing`.

If a judge asks "why so strict?": the quote must be on the page, both full names close to it (D35: a surname alone never counts), and the page must name the target's company (D30). Across four cold runs earlier in the night it threw out 29 of 38.

### 1:20 · Demo: know-tap (10 s)

**Screen:** Paul's tab; Nikolai Garnett in the org ring.

**Clicks:**
1. Click Nikolai's chip. The popover opens.
2. **Press 2 (Know a bit).** Not 1: the replay needs closeness 2 to match the recording.
3. Click **Find my path · 1 tapped**.

> "Kenny looked at this and said: I know Nikolai. A guess never makes a path: only the people you tap do."

### 1:30 · Demo: results (25 s)

**Screen:** the paths You → Nikolai → [PATH 1 TARGET] and You → Nikolai → [PATH 2 TARGET]; a receipt on the Nikolai hop; the message panel.

**Clicks:**
1. Point at the path, then the receipt on the You → Nikolai → Shopify hop.
2. Open **Things to talk about**, then the ask to Nikolai.

> "Three parts, all on one screen. One: who can say yes, [PATH 1 TARGET]. Two: who can introduce you, Nikolai. Here's the proof: a post Paul shared names Nikolai on the Shopify Foundations team. Three: what to say: things to talk about from [PATH 1 TARGET]'s own posts, the ask to Nikolai and a note he can forward. Kenny sends it himself. StanLead never sends anything."

Source: run snapshot, `paths[0].orgEvidence`: a LinkedIn post Paul Neuhart reshared (original author Ethan Seldner; Paul's own words: "Come join the wider team that I'm part of"), "Work with Nikolai Garnett on our analytics product…"; `messages["p_nikolai-garnett_lorinda-chaney"]` (talking points: the Dec 2018 Shopify Hack Days cover-letter workshop with Waterloo partners, and two more, each with a source). **[PATH SCORES]**: don't read scores aloud; if a judge asks, read them off the screen after the re-pin. The weakest link on screen is "both at Shopify, a large organisation": say so if asked, it's honest.

### 1:55 · Demo: Path Card and the real vouch (20 s)

**Screen:** the Path Card panel with its ladder (Found → Confirmed → Vouched → Accepted). Then the phone.

**Clicks:**
1. Click **Create Path Card** (the replay shows the run's real card, D25).
2. Hold up the phone: Nikolai's card. **Play Nikolai's real vouch.**
3. Point at the ladder: **Vouched**, level **Intro**. Not Accepted.

> "This is what travels. Nikolai opened it, tapped Intro and recorded this. [play the vouch] [PATH 1 TARGET] sees a real person vouching for Kenny, with the proof. His friend's voice does the vouching."

Source: `cards` row `zcbf-LQGr0` (status `vouched`), `vouches` row (level `intro`, audio recorded). After the re-pin the card id changes only if the path changes; [CHECK the card opens with the vouch from the re-pinned run's results].

**Vouch text (Text StanLead runs only):** the demo run was started on the web, so a vouch sends no text. If you rehearse a Text StanLead run instead, the vouch texts the presenter's phone at once ("Nikolai just vouched for you (intro). Send Lorinda this: …/c/{id}"): keep the phone unmuted. Each level texts once per card, so rehearse on a copy or vouch at another level first and flip to Intro live.

### 2:15 · Text StanLead: a judge texts it (25 s, then it runs on)

**Screen:** hand a judge their own phone (or the stage phone) with [STANLEAD TEXT ADDRESS] on a card. **Default: our simulated phone at `/dev/phone`.** Real iMessage only if the BlueBubbles smoke test passed.

**What happens (measured on the sim, warm cache):**

| After the first text | What arrives |
|---|---|
| 0 s | "On it. Who are you…" |
| 3 s | after their one-line profile: "Looking for who can say yes…" |
| 23.5 s | a numbered list of people near the target, plus a "Prefer tapping?" link |
| ~30 s | they reply "1": "Got it: [name]. Finding your best path…" |
| 43.3 s | the path, things to talk about, the forward-ready ask, the Path Card link |

> "No app, no login. Text StanLead a goal and your link, reply with the numbers of people you know, and the path and the ask come back. On our simulated phone, under a minute. Go ahead, try it."

If the BlueBubbles smoke test passed: "Text this number from your own phone. [REAL IMESSAGE TIME]." Otherwise don't say "iMessage".

Source: `/tmp/live2-report.md`, "Text Bridge": 43.3 s end to end on the sim (`MESSAGING=sim`), run `r_9fb6b0dfbcc0`, warm cache; a cold run is about +10 s. That was measured before the "Anyone you already know?" question; tell the judge "skip" is fine. Suggest a goal if they freeze: "[e.g. I want to get my band on a local festival lineup]". Don't warm the judge's goal.

### 2:40 · Close (20 s)

**Screen:** the judge's phone, or back to the results.

> "Reach anyone through people you already know. For creators, it's the same engine: a brand deal instead of a PM chat. [BACKUP-CREATOR: only if a `backup-creator` run is pinned, open `/?demo=backup-creator` and say 'this is a pinned creator run'.] Across four cold runs last night, StanLead threw out 29 of 38 links its own model proposed. A source for every link, and a real person vouching for you."

Then take questions while the judge's texts arrive; read the last one aloud when it lands. If a judge asks what's next for creators: "the Path Card becomes her media kit, with Book a call on her Stan page; and with her permission, StanLead reads her collaborations through the platforms' creator APIs, never by logging in as her." Say "next", never "we have".

**Cut from the earlier draft:** the creator persona as the main story (40k followers, skincare, her Stan link), the names-field beat (no UI field yet), the Your voice / Generic flip, shared places (the real run has no `place.shared`), and "StanLead remembers". StanLead remembers comes back only as [REHEARSE: a second goal from the same GitHub link whose orbit brings Nikolai back with "You told StanLead you know Nikolai Garnett"; replays drop memory suggestions (D40), so it must be a live run. Cut unless it works twice in rehearsal.]

---

## 60-second cut

For the final Build in Public video, a hallway, or a finalist stage that runs short.

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Phone: Nikolai's Path Card, the ask | "Last night our teammate Kenny reached Shopify's product team through someone he already knew. Here's the ask and the vouch." |
| 0:08 | Input: GitHub link + goal; **Find who can say yes** | "StanLead lets you reach anyone through people you already know. His GitHub and a goal." |
| 0:15 | Target tabs; Cole's farewell post | "Three people who can say yes. Cole fit best, but his own post says he left. StanLead caught it." |
| 0:24 | Orbit; source chip; **rejected** | "58 pages, 7 links kept, 1 thrown out: the podcast spelled him 'Paul Nuhort'. We don't guess." |
| 0:33 | Tap Nikolai, **Know a bit**, **Find my path** | "He doesn't remember his network. He recognises it." |
| 0:40 | Results: path, receipt, messages | "Who can say yes, who can introduce you, what to say. He sends it himself." |
| 0:48 | Phone: Nikolai's vouch plays | "And his friend vouches by voice. Built for creators: the same engine runs a brand deal." |

## 30-second cut

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Orbit around Shopify's product people, the counter | "StanLead lets you reach anyone through people you already know. It finds who can say yes, shows the people around them with a checked source for every link, and throws out what it can't prove." |
| 0:12 | Tap Nikolai → results | "Our teammate Kenny recognised Nikolai. StanLead wrote the path and the ask." |
| 0:21 | Phone: Nikolai's vouch plays | "And Nikolai vouched by voice. Built for creators, first used by a student." |

---

## Numbers we can say

Only these. Each one is measured, and the source is given.

| Say | Number | Source |
|---|---|---|
| This run's honesty counter (on stage) | **58** pages read, **7** links verified, **1** rejected | run `r_dbbaeb5f713f`, snapshot `stats`; re-check after the re-pin |
| The one rejected link | the podcast transcript spells him "Paul Nuhort" (`name_missing`) | snapshot `rejected[0]` |
| The stale catch | Cole Ashworth, fit 0.85, flagged `left_org` from his own farewell post (Apr 27 2026) | snapshot `targets[0].stale`; commit 4f37a62 |
| Targets in this run | 3 Shopify product people in 25 s; 10 people around them | DEVLOG "first real recognition test" |
| Across runs (the close only) | 4 cold first runs, one per goal: **29 of 38** candidate links thrown out (215 pages, 9 verified, 29 rejected) | `/tmp/live4-report.md`, "Pitch numbers" |
| Live testing | several live rounds overnight | DEVLOG (round numbering differs between entries: don't give a count) |
| Time from goal to people | median about 60 s, with 4 runs at once | `/tmp/live2-report.md` |
| Text StanLead end to end | 43.3 s from first text to Path Card link (sim, warm cache; cold about +10 s): "under a minute" | `/tmp/live2-report.md`, "Text Bridge" |
| Text StanLead over real iMessage | [TIME] | **BlueBubbles smoke test 3, not measured yet** |
| Messages got shorter and passed the rubric | before: 4 of 4 drafts failed (openers 91–114 words); after: 4 of 4 passed, openers 49–58 words | DEVLOG "messages pass a rubric" (D38, PR #89) |
| Same inputs, same targets | agency goal, warm runs 2 and 3: identical targets and reasons | DEVLOG D41 |
| Namesakes and the surname rule | 0 user-side edges in 9 runs and 14 correct `not_about_a` rejections after D35 | DEVLOG D35 entries |
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run | DEVLOG Sat Dec 5, 11:55 PM (before D38 added one fast call per run) |
| Tests | 1000+ tests pass on `main` | `pnpm test`; don't quote an exact count |
| Real users | 1 real run by a teammate, who recognised someone and got a voice vouch. [N more tried, M recognised someone] | this run; fill the bracket only from a measured tally |

Don't say: a path recall rate, a reply rate, that anyone accepted, the path scores before the re-pin, or that shared places or memory worked on real data.
