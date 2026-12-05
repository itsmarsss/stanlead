# 01 · Build plan

HackAI 3.0 Build Plan — Goal-to-Intro Path Finder · Dec 5, 2026 · @Mars

## Overview

We are building **Bridge** (working name): you say a goal out loud, and it finds the right person to reach, a warm path to them through people you know, and the messages to send at each step. Every link in the path comes with a public source. Nobody imports contacts, and the product does not depend on other users joining.

**Example:** "I'm a 40k beauty creator and I want a skincare brand deal." Bridge returns **Maya L., Creator Partnerships at Glow Recipe**, reachable through **Jordan**, whom you've collaborated with twice and who ran a campaign with Maya last spring. It also writes the ask to Jordan, a blurb Jordan can forward, and the opener for Maya.

### Key times

| When | What |
|---|---|
| Sat 6 PM | Work starts |
| Sun 4 AM | Demo path must be found, or switch to the backup goal |
| Sun 10 AM | Feature freeze |
| Sun 3:30 PM | Final Build in Public post |
| **Sun Dec 6, 4:00 PM** | **Submission deadline** |
| Sun 4:30 PM | Room judging, 4-minute demo |
| Sun 6:30 PM | Finalist pitches |

## What's scored or awarded

| What's scored or awarded | How Bridge addresses it |
|---|---|
| **Requirements** | All three parts of the prompt are on screen: pick who to reach (from a goal), see who can introduce you, get things to talk about |
| **Functionality** | One reliable end-to-end flow, plus a live run on a goal a judge chooses |
| **Creativity** | Starts from a goal rather than a known person, finds paths from public evidence, and shows a source for every link |
| **First Place ($15,000)** | All of the above, plus proof that a real intro request was sent through a Bridge path |
| **Build in Public ($5,000)** | Posts every few hours; final post up before 4:30 PM Sunday |
| **Most AI Native ($1,000)** | Agents research, extract, rank and write; there is no product without the AI |
| **Best for Creators ($1,000)** | The creator brand-deal example leads the demo |
| **Best Design ($1,000)** | A clean path view with sources on every link, and a single focused flow |

## Scope

We ship **one goal-to-messages flow that works reliably**, built as a web app. Anything outside it is a bonus that only goes in if the core is finished by **Sunday 10 AM**.

### Must have (core flow, P0)

- Goal input by voice (browser speech recognition) or text, plus a short profile of A: name and one or two links or handles.
- Goal → a description of the right person, which A can edit.
- Candidate Ds found through web search: shortlist 5–8.
- A general-purpose extractor that turns any web page into relationship lines (person, person, how they're connected, source URL).
- A's public circle and each D's public circle, built with the extractor.
- Meet in the middle: paths with one person in between (A→B→D) and company-level paths (A→someone at D's company→D).
- "Do you know them?" confirmation: A taps yes or no, then records a short voice note about each person they know.
- Ranking by goal fit × strength of the weakest link, with a source shown on every link.
- Message chain: the ask to B (with something in it for B), a blurb B can forward, and an opener for D based on D's recent public activity.
- Cache and replay for every step of a run, keyed by (A, goal).

### Nice to have (P1, only if the core is finished by Sunday 10 AM)

- Paths with two people in between (A→B→C→D), shown only when every link has a source.
- Messages written in A's style, learned from 3–5 of A's public posts.
- A small Chrome extension that reads LinkedIn mutual connections for the top 3 paths, started by the user, at most 10 profile views.
- A "Send" button that opens the real message box (Gmail or LinkedIn) with the draft filled in.

### Cut

- Account linking or OAuth (Gmail, LinkedIn, Instagram)
- Any background crawling or scraping of LinkedIn
- A stored central network database
- Network effects (invites, shared networks)
- More than 3 platform-specific connectors
- Login and user accounts: the demo runs as a single local user

## Architecture (summary)

Bridge is a single Next.js app. The server runs an 8-step pipeline and streams each step's results to the UI as they arrive, and every step's output is cached so demo runs can be replayed.

![Bridge pipeline · 8 steps over a cache layer](images/image1.png)

Steps 4 and 6 matter most: in step 4 the AI does the research, and in step 6 the user supplies the ground truth about who they actually know. Every step writes its output to the cache.

Full detail: [03-architecture.md](03-architecture.md).

### Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind | One repo for UI and API routes; fast to deploy |
| Streaming | Server-Sent Events from one `/api/run` route | Partial results appear in the UI as each step finishes |
| LLMs | OpenRouter key from Discord (OpenAI-compatible SDK) | Fast, cheap model for extraction; strong model for ranking and writing |
| Web search | Exa, Tavily or Brave Search API (whichever has free credits) | Finding candidate Ds and both people's public circles |
| Page reading | Server-side fetch + Mozilla Readability, or Jina Reader | Clean text for the extractor; no browser agent needed |
| Voice | Browser Web Speech API (Chrome) | Free, no setup, works in the demo browser |
| Cache | SQLite (better-sqlite3) | Saves every step by (A, goal) for replay |
| Hosting | Run locally for the demo; a second laptop as backup | Local avoids cold starts and Wi-Fi surprises. Vercel can't host this (see [D4](03-architecture.md#design-decisions-log)) |

### Data model (summary)

```
Person       { id, name, aliases[], headline, org, urls[] }
Edge         { from, to, relation, evidenceUrl, evidenceQuote, confidence }
TargetSpec   { roles[], orgTypes[], orgs[], why }
Candidate    { person: Person, fitScore, fitReason }
Confirmation { personId, knows, voiceNote, strength (1-3) }
Path         { nodes: Person[], edges: Edge[], fit, weakestLink, score, why }
Messages     { toB, forwardableBlurb, toD }
Run          { id, profile, goal, spec, candidates[], edges[], paths[], status, steps[] }
```

The exact TypeScript types are in [04-api-and-events.md](04-api-and-events.md#core-types-libtypests).

**Matching the same person across pages:** match on name plus organisation first. Run one LLM pass that merges near-duplicates ("Maya Lee" at Glow Recipe and "Maya L." at Glow Recipe). Keep it simple; the confirmation step catches what this misses. Full algorithm: [05-pipeline.md § Entity resolution](05-pipeline.md#entity-resolution-libresolvets).

## Implementation tasks

There are twelve tasks across four tracks. Each has a clear "done when" so nobody has to guess whether it's finished. Hour estimates are for one person; P0 tasks are the core flow, P1 tasks are nice to have.

| # | Track | Task | Done when | Hrs | Pri |
|---|---|---|---|---|---|
| 1 | Infra | Next.js repo, env with OpenRouter key, `llm()` wrapper with JSON mode, retries and timeouts | One script call returns valid JSON from both a fast model and a strong model | 1 | P0 |
| 2 | Infra | `/api/run` SSE route + step runner + SQLite cache keyed by (A, goal, step) | A run streams step events; a second identical run replays from the cache in under 5 s | 2 | P0 |
| 3 | Research | `search(q)` and `readPage(url)` helpers (search API + Readability), with a 10 s timeout per page | 10 queries in parallel return clean text in under 15 s | 1.5 | P0 |
| 4 | Research | Target spec: goal + profile → roles, org types, example orgs, search queries | 5 test goals (creator, job, investor, podcast, research) produce sensible specs | 1 | P0 |
| 5 | Research | Candidate finder: run spec queries, extract people, score fit, keep the top 5–8 | Real, named people with a source URL and a one-line fit reason for 4 of 5 test goals | 2 | P0 |
| 6 | Research | Edge extractor: page text → `Edge[]`, with a quote from the page as evidence; drop any edge whose quote isn't found in the page | 0 invented edges on 10 hand-checked pages; recall is good enough to find the demo path | 3 | P0 |
| 7 | Research | Circle builder for A and for each D (about 6 queries each: name + org, podcasts, collaborations, team page, press) + matching the same person across pages | A's circle has 15 or more people for a teammate; the demo D's circle includes the known bridge | 2 | P0 |
| 8 | Graph | Meet in the middle: overlap of A's circle and D's circle, plus a company-level fallback; score = fit × min(link strength) | Demo goal returns the known path ranked in the top 3 | 1.5 | P0 |
| 9 | UI | Screens: goal input with mic → live research feed → confirmation cards with voice note → ranked paths → message panel | Full flow is clickable start to finish with streamed data | 5 | P0 |
| 10 | Writing | Message chain: ask to B (with something in it for B), forwardable blurb, opener for D using D's recent activity and A's voice note | A teammate reads them and says they would send them as written | 1.5 | P0 |
| 11 | Writing | Style matching: 3–5 of A's public posts as style examples | Side-by-side with and without, and the difference is visible | 1 | P1 |
| 12 | Extras | Two-hop paths, a LinkedIn mutuals helper extension, and a "Send" button that fills the real message box | Each works on the demo goal without breaking the core flow | 4+ | P1 |

Total P0: about 20.5 person-hours.

The order to build in, with mocks so tracks don't block each other, is in [07-cache-ops-testing.md § Build order](07-cache-ops-testing.md#build-order).

### Extractor prompt (task 6), the most important prompt in the project

```
You extract relationships between real people from one web page.
Return JSON: {"edges":[{"from","to","relation","quote"}]}
Rules:
- Only relationships the page states directly (co-founded, worked with,
  hosted, co-authored, sponsored, interviewed, invested in, same team).
- "quote" = the exact sentence from the page that proves it, copied verbatim.
- Full names only. No guesses, no inferred friendships.
- If nothing qualifies, return {"edges":[]}.
```

After the LLM returns, **check in code that each quote actually appears in the page text, and drop any edge that fails.** This one check is what prevents invented connections. The production version of this prompt (with focal people, aliases, orgs and page date) is in [05-pipeline.md § Step 4](05-pipeline.md#step-4--circles-and-edge-extraction-4-circlests).

### Ranking rules (task 8)

> **Updated** to match the tech design (see [D1](03-architecture.md#design-decisions-log)). The earlier "confirmed + note = 3, confirmed = 2, public = 1" and "×0.6 for company paths" rules are replaced by the following.

- **A → B link strength:** Know well = 1.0, Know a bit = 0.7, closeness 1 = 0.45. The voice note can move closeness up or down by one. If the user skips the card, the link is 0.4 × the best public A–B edge confidence.
- **B → D link strength:** combined confidence of all public edges between them, capped at 0.95. A company-level link (B works at D's org) is a fixed 0.35.
- **Path score** = fit(D) × min(link strengths) × hop penalty (0.6 for two-hop) × 0.5 if the voice note signalled hesitation.
- Show the top 5 paths (at most 2 per D and 2 per B), and always show the reason behind each score.

Full formulas and the worked example: [05-pipeline.md § Scoring](05-pipeline.md#scoring-libscorets).

## Timeline

We freeze features at Sunday 10 AM and submit by 4 PM. The research pipeline and the UI are built in parallel overnight, and the real outreach goes out as soon as the demo path is found.

![Build timeline · Sat 6 PM to Sun 4 PM](images/image2.png)

| Workstream | Window |
|---|---|
| Infra and cache (tasks 1–2) | Sat 6 PM → Sat 9 PM |
| Research pipeline (tasks 3–8) | Sat 6 PM → Sun 4 AM |
| UI flow (task 9) | Sat 8 PM → Sun 6 AM |
| Message chain (task 10) | Sun 12 AM → Sun 3 AM |
| ◆ Send the real ask to B | Sun 2 AM |
| Integrate, tune demo path | Sun 4 AM → Sun 10 AM |
| **◆ Feature freeze** | **Sun 10 AM** |
| Polish, cache, record, rehearse | Sun 10 AM → Sun 3 PM |
| Build in Public posts | Sat 6 PM → Sun 3:30 PM |
| ◆ Submit | Sun 4 PM |

If the demo path isn't found by **Sunday 4 AM**, switch to the backup goal instead of tuning further. Sleep in shifts: a 2-hour block each, staggered so that someone is always awake on the research pipeline.

## Roles

| Role | Owns | Tasks |
|---|---|---|
| Pipeline lead | Search, extractor, circles, matching | 3, 5, 6, 7, 8 |
| Frontend lead | All screens, streaming UI, voice, design polish | 9 |
| Prompts and infra | LLM wrapper, cache, target spec, messages, demo tuning | 1, 2, 4, 10 |
| Story and demo | Build in Public posts, outreach, recording, pitch rehearsal | Demo plan, Build in Public |

With three people, the prompts-and-infra person also takes story and demo. With two, one person owns the pipeline and the other owns the UI and the story.
