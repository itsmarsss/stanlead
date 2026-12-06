# Pitch script: Bridge at HackAI 3.0

Draft for #33, refreshed after the Sun Dec 6 build (D37–D43, live smoke 2). Submission is **Sun Dec 6, 4 PM**; room judging is 4 minutes. This script runs **3:00**. The minute left over is for the judge's own text to Bridge (the last beat starts it at 2:30, and its replies land during the close and the first questions).

**Before you rehearse, fill in every `[BRACKET]`.** They depend on #24 (the real demo path), #26 (real users) and #59 (the Mac), which a person has to do. Don't say a number that isn't in the [Numbers we can say](#numbers-we-can-say) table.

**Who it's for:** a creator. Her identity is her Stan Store link. Step 1 reads it, and **Book a call** on her Path Card goes to that link (`pickBookingUrl` prefers a `stan.store/<handle>` link). The demo goal is a brand deal with a skincare brand.

**The one-line version:** a creator pastes her Stan link and says a goal (no name to type: Bridge reads it off her page), names anyone she already knows in this world; Bridge finds the person at the brand who can say yes and the people around them, each link backed by a public quote that code checks; she taps the people she knows; it writes the path, the things to talk about and the ask in her voice, and makes a Path Card that a friend vouches on and the brand books a call from, on her Stan page.

**Names in this script:** `Maya Lee`, `Glow Recipe`, `Jordan Park`, `Kay` and `Creator Week 2025` are the **synthetic fixture** (the `?mock=1` world and the D38/D39/D40 tests). On stage, use the names from the pinned live run: [CREATOR], [TARGET] at [BRAND], [BRIDGE], [SHARED PLACE]. If you show the mock, say "mock data".

---

## What makes us different (say these, in this order, if nothing else lands)

1. **Proof, not plausibility.** Every link is quote-checked against its source; the rejected count is on screen. "We threw out most of the links our own model proposed."
2. **It works live.** Four live rounds overnight, a preflight doctor, deterministic targets on a warm cache, a fallback chain.
3. **The judge participates.** They text Bridge from their own phone and get a path back.
4. **Built on Stan.** Her Stan Store is the input; the Path Card is her media kit.
5. **Recognition, not import.** We never ask for contacts; she recognises people in the orbit.

Voice input and written-for-you messages are not on this list on purpose: everyone has them.

## Setup (before you start talking)

- Tab 1: `https://[HOST]/?demo=demo`. The pinned run (`--pin demo`, on the hosted DB, pinned with `--know "[BRIDGE NAME]:3"`). The profile is only [CREATOR]'s Stan link (no name or about typed, D48), the goal field is empty, and the typing suggestion is running.
- Tab 2: the bridge's Path Card link (`/c/[id]?k=…`), open on a phone (**[BRIDGE]'s real phone if they're in the room, otherwise a teammate's**).
- Tab 3: `https://[HOST]/?demo=demo` again, already at the results of the same pinned run, for the "Bridge remembers" beat (see 2:15).
- The judge's phone or the stage phone for Text Bridge: the Bridge Apple ID's number or email on a card ([BRIDGE TEXT ADDRESS]). Fallback: `/dev/phone` on the sim deploy (see [demo-day-checklist.md](demo-day-checklist.md#if-things-break)).
- Chrome zoom 110%, notifications off.

---

## Full script (3:00)

| Clock | Beat | Who |
|---|---|---|
| 0:00 | Hook | [SPEAKER 1] |
| 0:15 | Problem, for a creator | [SPEAKER 1] |
| 0:30 | Input: her Stan link, the brand-deal goal | [SPEAKER 2] drives, [SPEAKER 1] talks |
| 0:45 | Ask who you know: she names one person | |
| 0:55 | Orbit and the honesty counter (rejected list) | |
| 1:10 | Know-tap | |
| 1:25 | Results: path and shared places | |
| 1:40 | Your voice vs Generic | |
| 1:55 | Path Card: vouch, **Book a call** on her Stan page | |
| 2:15 | Bridge remembers | [SPEAKER 2] |
| 2:30 | Text Bridge: a judge texts it | [SPEAKER 2] hands over the phone |
| 2:50 | Close: works for any ask, and the ask | [SPEAKER 1] |

### 0:00 · Hook (15 s)

**Screen:** the phone with [the reply from [TARGET]]. If there's no reply by Sun 2 PM, show the ask that was sent and [BRIDGE]'s vouch instead (#24 Gotchas).

> "Last night we used what we built to reach [TARGET], someone we had no way to contact. This is the reply. [or: This is the ask we sent, and [BRIDGE]'s vouch.] Every link behind it was checked against the page it came from, and you'll watch Bridge throw out the ones it couldn't prove."

**Why this hook:** every team in the room has voice input and model-written messages; by the third demo the judges are numb to both. What they will not see elsewhere is proof. Lead with the reply and the rejected links, not the mic.

### 0:15 · Problem, for a creator (15 s)

**Screen:** Tab 1, the input with [CREATOR]'s Stan link filled in.

> "A creator with 40 thousand followers wants a brand deal. Cold DMs to a brand get ignored. She almost certainly knows someone who knows the partnerships lead, she just can't remember who. The web says almost nothing about her friendships, but a lot about the brand's side: team pages, podcasts, panels. So we research their side, and let her *recognise* names instead of recalling them."

(The "40 thousand" is the fixture's "Beauty creator, 40k on YouTube" and the Text Bridge test profile. Replace with [CREATOR]'s real line.)

### 0:30 · Demo: input (15 s)

**Screen:** the profile row shows her Stan link; the goal field types an example behind a small typing bubble.

**Clicks:**
1. Point at the Stan link: the only thing in the profile. No name, no about. Step 1's feed line will read "Reading your page… you're [CREATOR]".
2. Click into the goal field and type, or hold the mic and say: "[DEMO GOAL, e.g. Land a paid brand deal with an indie skincare brand]".
3. Click **Find who can say yes**.

> "She pastes her Stan link and says the goal. That's the whole form: Bridge reads her name off the page."

Source: D48 (the name is read from A's page titles; live spot check: stan.store/erintremont → "Erin Tremont").

### 0:45 · Ask who you know (10 s)

**Screen:** the "Anyone you already know in this world?" prompt, then the feed line "Checking [BRIDGE], who you said you know".

**Clicks:**
1. She names one person: "[BRIDGE]".
2. Point at the feed line as the orbit starts.

> "Anyone you already know in this world? She names one person. Bridge checks them against every target's world first, and if a verified link turns up, that person is already a path."

Source: D49 (live, round six: the first orbit query was the given name with the target's company; 3.6 s later she was in the org ring and tapped; both paths went through her). **[CHECK at rehearsal: the web input's names field is waiting on the frontend (PRODUCT-NOTES §10).** If it isn't on screen, say the line over the input and point at the feed line, which the pinned run (`--know`) replays. Text Bridge asks the same question after the profile.]

### 0:55 · Demo: orbit and the honesty counter (15 s)

**Screen:** three target tabs; people drift into rings around the first target; the counter under **Find my path** counts up: "pages read · links verified · rejected".

**Clicks:**
1. Point at the target tabs: [TARGET], [ROLE] at [BRAND].
2. Click one person's source chip. The page opens with the quote highlighted. Come back.
3. Click the **rejected** number. The list of thrown-out links opens.

> "It aims for the person who can say yes. Every line has a source: click it, the page opens at the sentence. And this number keeps it honest: across four live runs tonight, 215 pages read, 9 links verified, 29 rejected. We throw out about three of every four links our model suggests, and show you which."

Source: `/tmp/live2-report.md`, "Three numbers for the pitch": the 4 independent first attempts (`r_d812ac6d6b7b`, `r_cf649db91a86`, `r_dfb1c2d6e623`, `r_23a8aa74eb4d`), pages 33+58+52+46, verified 1+3+5+2, rejected 7+16+14+2. Those runs were before D43; 11 verified is 9 distinct pairs. If a judge asks, say 9 distinct.

If a judge asks "why so many rejected?": the quote must be on the page, both full names close to it (D35: a surname alone never counts), and the page must name the target's company (D30).

### 1:10 · Demo: know-tap (15 s)

**Screen:** a chip glows ("We think you know them"): [BRIDGE].

**Clicks:**
1. Click [BRIDGE]'s chip. The popover opens.
2. Click **Know well** (or press 1). Hold the mic for a 5-second voice note: "[e.g. we did a collab video in the spring]".
3. Click **Find my path · 1 tapped**.

> "She named [BRIDGE], and Bridge found the proof. A name or a guess never makes a path alone: she taps, and says how she knows them."

Tap the same person as the pinned recording so phase 2 replays.

### 1:25 · Demo: results and shared places (15 s)

**Screen:** the path You → [BRIDGE] → [TARGET], a receipt on each hop; the message panel opens on **Things to talk about**.

**Clicks:**
1. Point at the receipt on the [BRIDGE] → [TARGET] hop.
2. In **Things to talk about**, point at the shared-place line. On screen it reads "You and [TARGET] both took part in [SHARED PLACE] (event)" (fixture: "You and Maya Lee both took part in Creator Week 2025").

> "The path, with the proof on every step. And something real to talk about: you and Maya both spoke at Creator Week 2025. Two pages, each checked, matched in code, not guessed by the model."

Source: D39 (shared places: each place quote passes `verifyQuote`, names the place and the person; matched in code, same year). The fixture match is "CreatorWeek 2025" ↔ "Creator Week 2025" (DEVLOG D39 entry). **Check the pinned run has a `place.shared`.** If it has none, cut the second sentence and point at a sourced talking point instead.

### 1:40 · Demo: Your voice vs Generic (15 s)

**Screen:** the **Ask [BRIDGE]** tab, then **Opener for [TARGET]**, with the Your voice / Generic toggle.

**Clicks:**
1. Click **Ask [BRIDGE]**. Read the first line aloud.
2. Flip to **Generic**. The greeting and "Thanks, [CREATOR]" sign-off come back. Flip back to **Your voice**.
3. Click **Opener for [TARGET]**. Point at its length.

> "This is in her voice, learned from her own Stan bio and posts: she never opens with 'Hi' or signs off, so neither does this. The opener starts with something the brand did, not flattery. She sends it herself. Bridge never sends anything."

**Keep this to one flip and one line.** Voice is table stakes this year; the point to land is that it is learned from *her* writing and that Bridge never sends on her behalf. Spend the saved seconds on the rejected list (0:55) and the judge's phone (2:30).

Source: D38 and DEVLOG "messages pass a rubric" (PR #89): after the change, 4 of 4 first drafts passed the linter with openers of 49–58 words (before: 91–114). "With the card, Your voice drops the greeting and sign-off (Kay's samples have none) and Generic keeps 'Hi Jordan, … Thanks, Kay'." This needs her own writing on one of her links (step 1 takes style samples from them); with none, the debug overlay says "No writing samples from your links" and both tabs read the same. Check the pinned run before rehearsing.

### 1:55 · Demo: Path Card, vouch, Book a call (20 s)

**Screen:** the Path Card panel with its ladder (Found → Confirmed → Vouched → Accepted). Then the phone.

**Clicks:**
1. Click **Create Path Card** (the replay shows the real card of the run it replays, D25).
2. Hold up the phone: [BRIDGE]'s view. Play [BRIDGE]'s real voice vouch.
3. On the laptop, open the target's view: the path, [BRIDGE]'s voice, the opener, **Book a call with [CREATOR]**. Hover it: the link is her Stan Store page.

> "This is what travels. [BRIDGE] opened it, tapped Intro and recorded this. [play 5 s] The brand sees a real person vouching for her, with the proof, and books a call straight on her Stan page. Her audience turns into income through someone she already knows."

If the pinned run came from Text Bridge (the presenter's phone texted it), the vouch also texts that phone at once: "[BRIDGE] just vouched for you (intro). Send [TARGET] this: …/c/{id}". The presenter's phone buzzes on stage: rehearse it, and keep the phone unmuted. A web-started run sends nothing. Each level texts once per card, so a rehearsal vouch on the pinned card uses up that text: rehearse on a copy, or vouch at a different level first and flip to Intro live.

If the real vouch isn't recorded: a teammate plays the bridge, taps **Intro**, records 10 s live, and the laptop's ladder moves to Vouched on its next poll. Say that it's a teammate.

### 2:15 · Bridge remembers (15 s)

**Screen:** a second goal from the same profile. Type "[SECOND GOAL, e.g. Get on a beauty podcast]" and press **Find who can say yes**. When [BRIDGE] (or anyone she tapped) appears in the orbit, the chip already glows with a grey pill: "You told Bridge you know [BRIDGE] ([DATE]), know well". Fixture wording: "You told Bridge you know Jordan Park (Sun Dec 6), know well".

> "Second goal, same creator. She told Bridge once that she knows [BRIDGE], and it remembers, labelled as hers. It still won't make a path until she taps again."

Source: D40. Memory is per owner (the first link, so her Stan link, or the Text Bridge phone number), never public evidence, never a path by itself; `MEMORY=1` must be on (the default). **Gotcha:** replays drop memory suggestions (D40), so this beat must be a *live* run whose orbit contains the person tapped in the pinned run, for the same owner. [CHECK at rehearsal: which second goal brings [BRIDGE] back into the orbit. If none does reliably, cut this beat and say the line during Text Bridge instead, where the last text says "I'll remember you know [BRIDGE] next time."]

### 2:30 · Text Bridge: a judge texts it (20 s, then it runs on)

**Screen:** hand a judge their own phone (or the stage phone) with [BRIDGE TEXT ADDRESS] on a card. Laptop stays on the results.

**What happens (measured on the sim, warm cache):**

| After the first text | What arrives |
|---|---|
| 0 s | "On it. Who are you…" |
| 3 s | after their one-line profile: "Looking for who can say yes…" |
| 23.5 s | a numbered list of people near the target, plus a "Prefer tapping?" link |
| ~30 s | they reply "1": "Got it: [name]. Finding your best path…" |
| 43.3 s | the path, things to talk about, the forward-ready ask, the Path Card link |

> "No app, no login. Text Bridge a goal, send your link or your name, say who you already know (or 'skip'), reply with the numbers of people you know, and the path and the ask come back as texts. Go ahead, try it. Your phone will have a Path Card link in under a minute."

Source: `/tmp/live2-report.md`, "Text Bridge": 43.3 s end to end on the sim (`MESSAGING=sim`), run `r_9fb6b0dfbcc0`, warm cache; a cold run is about +10 s. **Real iMessage (BlueBubbles) is not measured yet:** [REAL IMESSAGE TIME from imessage-setup.md smoke test 3]. Only say "real iMessage" if #59's smoke test passed; otherwise run it on `/dev/phone` and say "this is our fake phone; the same conversation runs over iMessage".

Since D48/D49 the profile can be a bare link or a name, and Bridge then asks once "Anyone you already know in this world? Send names, or 'skip'." The 43.3 s was measured before that question; tell the judge "skip" is fine.

Suggest a goal if the judge freezes: "[e.g. I want to get my band on a local festival lineup]". The judge's goal is live and cold: don't warm it.

### 2:50 · Close (10 s)

**Screen:** the judge's phone, or back to the orbit.

> "Same tool for any ask: an agency, an investor, a mentor. [N people here tried it; M recognised someone near their target.] A source for every link, a real person vouching for you, and the call booked on your Stan page. Next, with your permission, Bridge reads your collaborations through the platforms' own creator APIs, never by logging in as you."

Drop the bracketed sentence if #26 has no tally. Then take questions while the judge's texts arrive; read the last one aloud when it lands.

**Cut from the earlier draft to make room:** the separate "What makes it honest" beat (now inside 0:45 and the Q&A), the agency story (now one clause) and the long "What's next" (consented trust graph; say it only if asked, as "next", never "we have": `dev/research/passive-graph-engine.md`). The close keeps one "next" sentence: creator APIs with consent, never a login agent (PRODUCT-NOTES §9). If the close runs long, drop the bracketed tally first.

---

## 60-second cut

For the final Build in Public video, a hallway, or a finalist stage that runs short.

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Phone: the reply (or the ask + vouch) | "We reached [TARGET] through someone we already knew, using what we built." |
| 0:07 | Input with her Stan link; type [DEMO GOAL]; **Find who can say yes** | "A creator pastes her Stan link and says a goal: a brand deal. No name to type, no contacts." |
| 0:14 | Orbit filling; click a source chip; click **rejected** | "It finds who can say yes and the people around them. Every link has a checked source. Tonight it threw out 39 of the links its own model proposed." |
| 0:26 | Tap [BRIDGE], **Know well**, **Find my path** | "She doesn't remember her network. She recognises it." |
| 0:33 | Things to talk about (shared place); flip Your voice / Generic | "Something real to talk about, and the ask in her own voice. She sends it." |
| 0:43 | Phone: the vouch plays; target view, **Book a call** | "Her friend vouches by voice, and the brand books a call on her Stan page." |
| 0:52 | Phone: the Text Bridge thread | "Or just text it. Any ask: an agency, an investor, a mentor." |

## 30-second cut

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Orbit filling around [TARGET], the counter counting | "Bridge takes a creator's Stan link and a goal, finds who can say yes, and shows the people around them, every link checked. It throws out the ones it can't prove." |
| 0:12 | Tap [BRIDGE] → results, Your voice | "She taps who she knows. It writes the path and the ask in her voice." |
| 0:21 | Phone: vouch plays, **Book a call** | "Her friend vouches by voice; the brand books on her Stan page." |

---

## Numbers we can say

Only these. Each one is measured, and the source is given. Say "synthetic" or "on mock data" where the source does.

| Say | Number | Source |
|---|---|---|
| Honesty counter, tonight | 4 live cold runs (round four, after all fixes): **215** pages read, **9** links verified (9 distinct pairs), **29** candidate links rejected; about 3 of every 4 thrown out | `/tmp/live4-report.md`, "Pitch numbers" (4 cold first runs, one per goal) |
| Time from goal to people | median about 60 s, with 4 runs at once | `/tmp/live2-report.md`, same section |
| Text Bridge end to end | 43.3 s from first text to Path Card link (sim, warm cache; cold about +10 s) | `/tmp/live2-report.md`, "Text Bridge" |
| Text Bridge over real iMessage | [TIME] | **#59 smoke test 3, not measured yet** |
| Messages got shorter and passed the rubric | before: 4 of 4 drafts failed (openers 91–114 words); after: 4 of 4 passed, openers 49–58 words | DEVLOG "messages pass a rubric" (D38, PR #89), 11 live calls on two fixtures |
| Your voice vs Generic | Your voice drops the greeting and sign-off when her samples have none; Generic keeps them | same entry (fixture: Kay → Jordan → Maya) |
| Same inputs, same targets | agency goal, warm runs 2 and 3: identical targets and reasons; Wendy Corey's 0.72 held across all three runs; run 3's target step 28 ms | DEVLOG "step 3 picks the same targets twice" (D41) |
| Namesakes and the surname rule | live: "Marcus Chen" was linked to a cardiologist and to Dave Ramsey from a quote that never named him; after D35 and its follow-up, 0 A-side edges in 9 runs and 14 correct `not_about_a` rejections | DEVLOG D35 entries; `/tmp/live2-report.md`, "Before and after" |
| Duplicate counts fixed | 58 "verified" was 47 distinct links; counts are now recomputed from the snapshot | DEVLOG D43 |
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run; run 1 was 99k tokens, $0.036 | DEVLOG Sat Dec 5, 11:55 PM (measured before D38 added one fast call per run) |
| The first person-to-research time got cut | run 1 112 s → run 2 41 s | DEVLOG Sat Dec 5, ~7 PM |
| Any-goal research | agency goal: founder/owner of an Austin web design agency at fit 0.9 | DEVLOG "research works for any goal (D34)" |
| Doctor preflight | 1.5 s on the dev laptop | DEVLOG "demo doctor, warm-up" |
| Tests | [N] tests pass on `main` | **run `pnpm test` on `main` before quoting**; the last DEVLOG counts (643, 590) come from branches merged in different orders |
| Real users | [N] tried, [M] recognised someone, [K] sent the ask | **#26, not measured yet** |

Don't say: a path recall rate, a reply rate, how many guests D42 recovered (no live rerun yet), how well lead affinity works (D39: "no live run yet: the weights are untuned guesses"), or anything about boosters' accuracy.
