# 01 · Build plan

HackAI 3.0 · Dec 5–6, 2026 · spec **v3 (recognition flow)**. Replaces the v2 plan (kept in [`../hackai-build-plan.docx`](../hackai-build-plan.docx)). Tim's Keystone plan ([`../tim-hackai-plan.md`](../tim-hackai-plan.md)) supplied the Path Card, the consent ladder and the vouch; its system-design half is cut.

## Overview

**StanLead** (working name): say a goal, and it finds the person who can say yes. Then it shows you the people around that person, each linked to them by a public source, and you tap the ones you know. One tap becomes a ranked warm path, things to talk about, the messages for each step, and a **Path Card** your friend can vouch on with their voice. The target opens the card and books a call on Stan.

> **The insight:** you already know someone who knows them. You just can't remember who. People are bad at listing their network on demand, imports are friction (and LinkedIn is locked down), and the public web barely records an ordinary person's relationships. But the public web is rich on the *target's* side (team pages, panels, podcasts, campaigns), and people are excellent at *recognising* names. So we research the target's side and let the user recognise.

**Illustrative example** (the real demo path is chosen in #24): "I'm a 40k beauty creator and I want a skincare brand deal."
1. StanLead picks **Maya Lee, Creator Partnerships at Glow Recipe** (source: a search result).
2. Around Maya it shows 30-odd people with receipts: creators from her campaigns, co-speakers at Creator Week, her team.
3. You tap **Jordan Park**: "we did two collabs, talked in the spring." It had already guessed, from a video you both appear in.
4. You get the path, three things to talk about with Jordan and with Maya, the ask to Jordan, a blurb Jordan can forward, and the opener for Maya, all in your writing voice.
5. Jordan opens the Path Card on their phone, taps **Intro**, and records 10 seconds. Maya sees Jordan's voice and books a call on your Stan Store.

### Key times

| When | What |
|---|---|
| Sat 10:30 AM | v3 approved, issues created |
| Sat 1 PM | Spike go/no-go (#2) |
| Sat 3 PM | **M1 · Foundations + spike** |
| Sat ~11 PM | Send the real Path Card to the real bridge (#24) |
| Sun 2 AM | **M2 · End-to-end** |
| Sun 10 AM | **M3 · Feature freeze** |
| Sun 3:30 PM | Final Build in Public post |
| **Sun 4:00 PM** | **M4 · Submit** |
| Sun 4:30 PM | Room judging, 4-minute demo |
| Sun 6:30 PM | Finalist pitches |

## What's scored or awarded

| What's scored or awarded | How StanLead addresses it |
|---|---|
| **Requirements** | Three labelled parts on screen: **Who can say yes** (targets), **Who can introduce you** (the orbit and paths), **Things to talk about** (its own panel, first tab) |
| **Functionality** | Works live on a judge's own goal: they tap names they know. No import, no pre-seeded graph |
| **Creativity** | Recognition instead of recall or import; a source on every link that opens the page at the quote; a friend's voice vouch on a shareable card |
| **First Place ($15,000)** | All of the above, plus a real intro we sent through StanLead and its reply, plus real users at the event |
| **Build in Public ($5,000)** | Posts every few hours; real-user reactions as clips; final post before 3:30 PM Sunday |
| **Most AI Native ($1,000)** | Agents pick the target, research outward, follow leads, verify, rank and write; the honesty counter shows the work |
| **Best for Creators ($1,000)** | Reads your Stan Store or link-in-bio, writes in your voice, ends in a booked call on Stan |
| **Best Design ($1,000)** | The orbit screen (people stream in around the target, the path draws when you tap) and the Path Card |

## Scope

One focused flow that works reliably, on a hosted web app.

### Must have (P0)

- **Input:** a goal by voice or text, plus one line about you; optional links. Link-in-bio pages (Stan Store, Linktree) are read for handles and a booking link.
- **Targets:** goal → target spec → **3 targets**, each with a source and a fit reason. Named people in the goal ("get on Ali Abdaal's podcast") become targets, plus the people who decide for them. LinkedIn **search results** count as evidence; LinkedIn pages are never opened.
- **Orbit:** the people around each target, each with a quote-checked source. A linked ring (direct relationship) and an org ring (works at the target's org, for company paths). One **lead-following** round per target.
- **Suggestions:** "We think you know them" from your own public footprint.
- **Recognition:** tap people you know **while research runs**; Know well / Know a bit; a 5-second voice note.
- **Ranking:** fit × weakest link; a source on every link; **receipts open the page scrolled to the quote**.
- **Things to talk about** + messages (ask to B, forwardable blurb, opener for D) **in your voice**, with a Generic toggle.
- **Earn a link** when there's no path: 3 public steps toward the target, each sourced.
- **Path Card:** a bridge view (Intro / Mention me / Advice only / Not now + a voice vouch) and a target view (the path, the vouch audio, the opener, **Book a call**), with the **consent ladder** Found → Confirmed → Vouched → Accepted.
- **Honesty counter:** pages read · links verified · rejected.
- Cache, replay and pinning; hosted on one always-on instance with a volume.

### Nice to have (P1, only after every P0 is done and before Sun 10 AM)

- Photos on orbit chips (#27)
- A share preview image for Path Cards (#28)
- "Know anyone at {org}?" name entry (#29)
- **Mutuals screenshot booster** (#30): paste a screenshot of the target's "Followed by…" / "mutual connections" list
- **LinkedIn connections CSV booster** (#31)
- Debug overlay (#32)

The boosters become P0 if the spike says so (#2).

### Cut

- Two-hop paths (A → B → C → D)
- OAuth or account linking; opening LinkedIn pages; any background crawling
- A central network database; login and user accounts
- Tim's system design: GraphQL, Inngest, Postgres/pgvector, Redis, the bandit, the 11-tool agent, the X API
- Editing the target spec chips; the voice brain-dump; a separate ranking screen; a hands-free voice conversation
- Researching judges in advance; messaging Stan staff as a demo target
- Sending anything on the user's behalf

## Architecture (summary)

```mermaid
flowchart LR
  G[Goal] --> S[Spec] --> T[3 targets] --> O[Orbit around each target]
  AS[Your footprint] -. suggests .-> O
  O --> K[You tap who you know] --> R[Rank] --> M[Talking points + messages] --> C[Path Card + vouch]
  R -. no path .-> E[Earn a link]
```

One Next.js app on one hosted instance. Phase 1 streams research to the orbit screen while the user taps; phase 2 ranks and writes when they press **Find my path**. Every search, page read and model call goes through a SQLite cache, so runs can be replayed. Full detail: [03-architecture.md](03-architecture.md).

### Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind | One repo for UI and API routes |
| Streaming | Server-Sent Events from `POST` routes | People appear as they're found |
| LLMs | OpenRouter key from Discord (OpenAI-compatible SDK) | Fast model for extraction; strong model for spec, scoring, writing |
| Web search | Exa (preferred: returns page text), Tavily or Brave | Targets, orbits, hooks |
| Page reading | Server-side fetch + Mozilla Readability; Jina Reader fallback | Clean text for the extractor |
| Voice | Web Speech API (goal, voice notes); MediaRecorder (the vouch) | Free; no setup |
| Storage | SQLite (better-sqlite3) on a persistent volume | Cache, runs, events, cards; audio files beside it |
| Hosting | Railway (or Fly), one instance, HTTPS | Path Cards open on any phone; mic needs HTTPS. Local copy for offline replay |

## Work tracking

**The backlog is GitHub issues.** Each issue is scoped for one person or agent: why it matters, what to build, interfaces, files, acceptance criteria, how to verify, what's out of scope, gotchas, and which spec section it implements. Start from the pinned tracker issue (#35).

| Milestone | Issues |
|---|---|
| **M1 · Foundations + spike** (Sat 3 PM) | #1 scaffold · #2 spike · #3 LLM + cache · #4 search + pages · #5 verification · #6 runner + routes · #7 people index · #8 graph + scoring · #9 deploy · #10 app shell + input |
| **M2 · End-to-end** (Sun 2 AM) | #11 profile · #12 targets · #13 orbit · #14 suggestions · #15 taps + ranking · #16 messages · #17 earn a link · #18 orbit view · #19 orbit screen · #20 results · #21 card API · #22 card pages · #23 replay · #24 demo path |
| **M3 · Feature freeze** (Sun 10 AM) | #25 eval · #26 real users · P1: #27 photos · #28 share image · #29 know-anyone · #30 mutuals booster · #31 CSV booster · #32 debug overlay |
| **M4 · Submit** (Sun 4 PM) | #33 pitch + rehearsal · #34 Build in Public |

**Critical path:** #1 → #3/#4/#5 → #6 → #12 → #13 → #15 → #16, with #18/#19 on the frontend side.

## Ranking rules (summary)

- **A → B link:** from your tap. Know well = 1.0, Know a bit = 0.7, closeness 1 = 0.45. The voice note can move closeness by one (never for "it's been a while").
- **B → D link:** the combined confidence of every public edge between them, capped at 0.95. A company link (B works at D's org) is 0.35.
- **Score** = fit(D) × the weakest link, halved if the voice note sounded hesitant.
- Top 5 paths (at most 2 per D and 2 per B), each with the reason behind its score.

Full formulas and the worked example: [05-pipeline.md § Scoring](05-pipeline.md#scoring-libscorets).

## Timeline (from Sat 10:30 AM)

| When | What |
|---|---|
| Sat 10:30 AM – 12 PM | #1 scaffold. #2 spike starts right away (it doesn't need the scaffold). Ask your mentor for the full theme |
| Sat 12 – 3 PM | M1 in parallel: #3, #4, #5, #6, #7, #8, #9, #10. **1 PM: spike go/no-go** |
| Sat 3 – 10 PM | Pipeline #11–#17; frontend #18–#20; cards #21–#22. BiP: the problem, the insight |
| Sat 10 PM – 2 AM | Integration on the hosted URL; #23 replay; **#24: send the real Path Card by ~11 PM** |
| Sun 2 AM | M2 end-to-end checkpoint |
| Sun 2 – 8 AM | #25 eval and tuning; P1s; sleep in shifts (2-hour blocks, someone always awake on the pipeline) |
| Sun 8 – 10 AM | #26 real users at the event; pin the demo goal + 2 backups |
| **Sun 10 AM** | **Feature freeze** |
| Sun 10 AM – 3 PM | #33: polish, fallback video, rehearse 3× with a timer, demo-day checklist |
| Sun 3:30 PM | Final Build in Public post (#34) |
| **Sun 4 PM** | **Submit** |

**If the demo path isn't real by Sunday 4 AM**, switch to a backup goal instead of tuning further.

## Roles

| Role | Owns | Issues |
|---|---|---|
| Pipeline lead | Search, orbit, people index, graph, eval | #2, #4, #5, #7, #8, #13, #14, #25 |
| Frontend lead | Every screen, the orbit, the card pages, design polish | #10, #18, #19, #20, #22 |
| Prompts and infra | Scaffold, LLM, runner, deploy, targets, ranking, messages, replay | #1, #3, #6, #9, #11, #12, #15, #16, #17, #21, #23 |
| Story and demo | Demo path, real users, pitch, Build in Public | #24, #26, #33, #34 |

With three people, prompts-and-infra also takes story and demo. With two, one person owns the pipeline and prompts, the other owns the UI, cards and story. Coding agents can take any issue labelled `agent-ready`.
