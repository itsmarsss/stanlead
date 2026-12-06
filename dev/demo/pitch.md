# Pitch script: Bridge at HackAI 3.0

Draft for #33. Submission is **Sun Dec 6, 4 PM**; room judging is 4 minutes. This script runs **3:00**, which leaves about a minute for a judge's own goal (the live beat in [02 § 4-minute script](../docs/02-demo-and-story.md#4-minute-script)).

**Before you rehearse, fill in every `[BRACKET]`.** They depend on #24 (the real demo path) and #26 (real users), which a person has to do. Don't say a number that isn't in the [Numbers we can say](#numbers-we-can-say) table.

**The one-line version:** say a goal; Bridge finds the person who can say yes and the people around them, each link backed by a public source whose quote is checked in code; you tap the people you know; it writes the path, the things to talk about and the messages, and makes a Path Card that a friend vouches on with their voice.

---

## Setup (before you start talking)

- Tab 1: `https://[HOST]/?demo=demo`. The profile is pre-filled, the goal field is empty, and the typing suggestion is running.
- Tab 2: the bridge's Path Card link (`/c/[id]?k=…`), open on a phone (**[BRIDGE]'s real phone if they're in the room, otherwise a teammate's**).
- Tab 3: `https://[HOST]/?live=1` for the judge's turn.
- Chrome zoom 110%, notifications off. See [demo-day-checklist.md](demo-day-checklist.md).

---

## Full script (3:00)

| Clock | Beat | Who |
|---|---|---|
| 0:00 | Hook | [SPEAKER 1] |
| 0:15 | Problem | [SPEAKER 1] |
| 0:35 | Demo: input | [SPEAKER 2] drives, [SPEAKER 1] talks |
| 0:50 | Demo: orbit and honesty counter | |
| 1:15 | Demo: know-tap | |
| 1:30 | Demo: results | |
| 1:45 | Demo: Path Card and vouch | |
| 2:05 | What makes it honest | [SPEAKER 2] |
| 2:25 | It works for any goal | [SPEAKER 2] |
| 2:40 | What's next | [SPEAKER 1] |
| 2:50 | The ask | [SPEAKER 1] |

### 0:00 · Hook (15 s)

**Screen:** the phone with [the reply from [TARGET]]. If there's no reply by Sun 2 PM, show the ask that was sent and [BRIDGE]'s vouch instead (#24 Gotchas).

> "Last night we used what we built to reach [TARGET], someone we had no way to contact. This is [her/his] reply. [or: This is the ask we sent, and [BRIDGE]'s vouch.]"

### 0:15 · Problem (20 s)

**Screen:** stay on the phone, or switch to Tab 1.

> "You almost always know someone who knows the person you want to meet. You just can't remember who. Nobody can list their network on demand, LinkedIn is locked down, and the public web barely records an ordinary person's friendships. But the web says a lot about the *target's* side: team pages, case studies, podcasts, panels. So we research their side, and let you *recognise* names instead of recalling them."

### 0:35 · Demo: input (15 s)

**Screen:** Tab 1. The goal field is typing an example goal behind a small typing bubble.

**Clicks:**
1. Point at the field while it types. Don't touch it yet.
2. Click into the field (the suggestion stops) and type, or hold the mic and say, the demo goal: "[DEMO GOAL]". Grey ghost text may finish the sentence; Tab takes it.
3. Click **Find who can say yes**.

> "One sentence. Type it or say it. If you don't know where to start, it suggests goals for anything: an agency, an investor, a mentor, a brand deal. Your name, one line about you and your links are already filled in."

### 0:50 · Demo: orbit with the honesty counter (25 s)

**Screen:** three target tabs; people stagger into rings around the first target; the counter under **Find my path** counts up ("pages read · links verified · rejected").

**Clicks:**
1. Point at the target tabs.
2. Click one person's source chip. The source page opens with the quote highlighted. Come back.
3. Click the **rejected** number in the counter. The list of thrown-out links opens.

> "It aims for the person who can actually say yes, not the most famous name: [TARGET], [ROLE] at [ORG]. Around them, the people they've publicly worked with. Every line has a source. Click it, and the page opens at the sentence. And this number: links the model claimed that no page backed up. We threw them out, and we show you that we did."

If the replay is still filling, keep talking: it is a real recorded run replayed at about a third of its original timing ([02 § How the demo maps to the system](../docs/02-demo-and-story.md#how-the-demo-maps-to-the-system)).

### 1:15 · Demo: know-tap (15 s)

**Screen:** a chip glows ("We think you know them"): [BRIDGE].

**Clicks:**
1. Click [BRIDGE]'s chip. The popover opens.
2. Click **Know well** (or press 1). Hold the mic for a 5-second voice note: "[e.g. we worked together on X, talked last month]".
3. Click **Find my path · 1 tapped**.

> "It guessed [BRIDGE] from my own public links, but a guess never makes a path. I tap, and say how I know them. You don't have to remember your network. You recognise it."

### 1:30 · Demo: results (15 s)

**Screen:** the path You → [BRIDGE] → [TARGET], with a receipt on each hop, the fit, the weakest link; the message panel opens on **Things to talk about**.

**Clicks:**
1. Point at the receipt on the [BRIDGE] → [TARGET] hop.
2. Scroll the **Things to talk about** tab (three with [BRIDGE], three with [TARGET], each tied to something public).
3. Click the ask to [BRIDGE]. Flip **Generic** once, then back to **Your voice**.

> "The path, with the proof on every step. Things to talk about, tied to what they've actually done. And the ask, written in my voice, so [BRIDGE] can do the favour in a minute. I send it myself. Bridge never sends anything."

### 1:45 · Demo: Path Card and the vouch (20 s)

**Screen:** the Path Card panel with its ladder (Found → Confirmed → Vouched → Accepted). Then the phone.

**Clicks:**
1. Click **Create Path Card** (the replay shows the real card, because cards follow the run they were replayed from: D25).
2. Hold up the phone: [BRIDGE]'s view. Play [BRIDGE]'s real voice vouch.
3. Back on the laptop, open the target's view: the path, [BRIDGE]'s voice, the opener, **Book a call**.

> "This is what travels. [BRIDGE] opened it on their phone, tapped Intro and recorded this. [play 5 s] [TARGET] sees a real person vouching for me, with the proof, and books a call on my Stan page. That's the difference between a warm intro and spam."

If the real vouch isn't recorded: a teammate plays the bridge, taps **Intro**, records 10 s live, and the laptop's ladder moves to Vouched on its next poll. Say that it's a teammate.

### 2:05 · What makes it honest (20 s)

**Screen:** back to the orbit, or the results with a receipt open.

> "Three rules are written into the code, not just the prompt. One: no made-up connections. Every link's quote is checked against the page before you see it, and if it isn't there, it's thrown out. Two: a path only goes through people *you* tapped. A guess never becomes an intro. Three: nothing in the demo is hard-coded. What you saw is a real run, recorded and replayed. Yours, in a minute, will be live."

### 2:25 · It works for any goal (15 s)

**Screen:** the input screen's example cards (agencies, contractors, investors).

> "We first tuned it on creators, and found the research had creator words built in: podcasts, campaigns. So the goal now decides what a connection looks like. For 'find a web design agency', it searched for case studies, clients and testimonials, and found the founder of a local agency with a 0.9 fit. A namesake used to slip through, too, so now a page only counts if it names the target's company."

Source: DEVLOG "research works for any goal (D34)" (PR #65) and D30. **If PR #65 isn't merged before the demo, cut the agency sentence** and keep "the goal decides what a connection looks like" only if it's on `main`.

### 2:40 · What's next (10 s)

> "Next, every vouch becomes a consented edge: the people who vouched for you, and with their permission, their friends', so a second search finds a trusted path. No background scraping, no shadow profiles."

Source: [dev/research/passive-graph-engine.md](../research/passive-graph-engine.md), recommendation. It is research only; say "next", never "we have".

### 2:50 · The ask (10 s)

> "[N] people here tried it; [M] recognised someone near their target. Now it's your turn: who do you want to reach this year?"

Then hand over Tab 3 (`?live=1`). If #26 has no tally, drop the first sentence.

---

## 60-second cut

For the final Build in Public video, a hallway, or a finalist stage that runs short.

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Phone: the reply (or the ask + vouch) | "We reached [TARGET] through someone we already knew, using what we built." |
| 0:08 | Input, typing suggestion; type [DEMO GOAL], **Find who can say yes** | "Say a goal. It finds the person who can say yes." |
| 0:15 | Orbit filling; click one source chip; point at the counter | "And the people around them. Every link has a source, and the quote is checked in code. These rejected ones, it tried to make up." |
| 0:30 | Tap [BRIDGE], **Know well**, **Find my path** | "You don't remember your network. You recognise it." |
| 0:38 | Results: receipts, Things to talk about, the ask | "The path, things to talk about, and the ask in your voice. You send it." |
| 0:48 | Phone: the vouch plays; target view with **Book a call** | "Your friend vouches with their voice. Any goal. A source for every link. A real person vouching for you." |

## 30-second cut

| Clock | Screen | Say |
|---|---|---|
| 0:00 | Orbit filling around [TARGET] | "Bridge takes a goal, finds who can say yes, and shows the people around them, each with a checked public source." |
| 0:10 | Tap [BRIDGE] → results | "You tap who you know. It writes the path, what to talk about and the ask, in your voice." |
| 0:20 | Phone: vouch plays | "Your friend vouches by voice. No made-up links, no auto-sending." |

---

## Numbers we can say

Only these. Each one is measured, and the source is given. Say "synthetic" or "on mock data" where the source does.

| Say | Number | Source |
|---|---|---|
| A fresh live run costs about three to four cents | $0.025–0.036 per fresh run; run 1 was 99k tokens, $0.036 | DEVLOG Sat Dec 5, 11:55 PM (Tim), "first live runs" |
| We budgeted for far more | ~280k tokens per run (the estimate) | AGENTS.md § Commands; 07 § cost; DEVLOG 11:55 PM says fresh runs were "far under" it |
| The first person-to-research time got cut | run 1 112 s → run 2 41 s; a later fresh run had phase 1 done at 48 s | DEVLOG Sat Dec 5, ~7 PM (Mars) |
| Namesakes went to zero on the same goal | run 1: 1 "verified" link was a namesake's, 5 of 6 leads about other people; run 6: 0 namesake links, 0 broker pages | DEVLOG 11:55 PM; D30, D31 |
| Better prompts found more real links and fewer bad ones | verified links 4 → 9, rejected 4 → 0 (same goal) | DEVLOG ~7 PM, "Then" |
| Writing got faster | a 60-word message 663 → 124 tokens, 4.2 → 1.4 s; with one tap, rank 1.4 s, messages 14 s | DEVLOG ~7 PM, "Reasoning effort" |
| Any-goal research | agency goal: founder/owner of an Austin web design agency at fit 0.9; podcast goal: path + messages ~20 s after a tap | DEVLOG "research works for any goal (D34)", PR #65 (open at time of writing) |
| Tests | 435 unit tests on `main` | DEVLOG Sun Dec 6, motion entry |
| Real users | [N] tried, [M] recognised someone, [K] sent the ask | **#26, not measured yet** |
| Spike: did people recognise anyone? | [result] | **#2, not measured yet** |

Don't say: a path recall rate, a reply rate, or anything about boosters' accuracy. None of these were measured live (DEVLOG 11:30 PM, boosters: "nothing measured live").
