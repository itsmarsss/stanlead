# Backlog

**The backlog lives in [GitHub issues](https://github.com/itsmarsss/hackaistan3.0/issues).** Start from the pinned tracker issue (#35). This file is only a map.

- Pick something: `gh issue list --label agent-ready --label P0 --state open`
- Take it: `gh issue edit <n> --add-assignee @me`, then branch `<n>-<slug>` from `main`
- Finish it: a PR whose body starts with `Closes #<n>`
- Found a bug: `gh issue create --label bug` (say where, how to reproduce, and what you expected)

## Map

| # | Issue | Track | Pri | Milestone | Depends on |
|---|---|---|---|---|---|
| 1 | Scaffold the app: contracts, mock streams, test setup | infra | P0 | M1 | — |
| 2 | Spike: measure recognition yield on 10 real goals | spike | P0 | M1 | — |
| 3 | LLM wrapper, SQLite database and cache | infra | P0 | M1 | 1 |
| 4 | Web search, LinkedIn results and page reading | pipeline | P0 | M1 | 1 (3 for the SQLite cache) |
| 5 | Quote verification | pipeline | P0 | M1 | 1 |
| 6 | Run registry, runner with stub steps, streaming routes, CLI | infra | P0 | M1 | 1, 3 |
| 7 | People index: incremental entity resolution | pipeline | P0 | M1 | 1 |
| 8 | Paths from taps and scoring | pipeline | P0 | M1 | 1 |
| 9 | Deploy to Railway with a persistent volume | infra | P0 | M1 | 1 |
| 10 | App shell, UI state, input screen with voice | frontend | P0 | M1 | 1 |
| 11 | Step 1: profile and link-in-bio pivot | prompts | P0 | M2 | 3, 4, 5, 6 |
| 12 | Steps 2–3: target spec and target discovery | prompts | P0 | M2 | 3, 4, 5, 6, 7 |
| 13 | Step 4: orbit research around each target | pipeline | P0 | M2 | 4, 5, 6, 7, 12 |
| 14 | "We think you know them" suggestions | pipeline | P0 | M2 | 11, 13 |
| 15 | Know taps, voice notes and ranking | prompts | P0 | M2 | 6, 7, 8, 13 |
| 16 | Hooks, messages, things to talk about, your-voice style | prompts | P0 | M2 | 6, 15 |
| 17 | Earn-a-link fallback | prompts | P0 | M2 | 16 |
| 18 | Orbit view component | frontend | P0 | M2 | 1, 10 |
| 19 | Orbit screen: tabs, feed, honesty counter, know popover | frontend | P0 | M2 | 10, 18 |
| 20 | Results screen: paths, receipts, message panel, card panel | frontend | P0 | M2 | 10 |
| 21 | Path Card API: cards, vouches, audio | cards | P0 | M2 | 3, 6 |
| 22 | Path Card pages: bridge view and target view | cards | P0 | M2 | 21, 9 |
| 23 | Replay, pinning and demo links | infra | P0 | M2 | 6, 15 |
| 24 | Demo path: real path, real Path Card, real vouch | demo | P0 | M2 | 13, 15, 16, 22 |
| 25 | Eval harness: hallucination check, yield, timings | eval | P0 | M3 | 6, 13, 15, 2 |
| 26 | Real users at the event | demo | P0 | M3 | M2 |
| 27 | Photos on orbit chips | pipeline + frontend | P1 | M3 | 13, 18 |
| 28 | Share preview image for Path Cards | cards | P1 | M3 | 22 |
| 29 | "Know anyone at {org}?" name entry | pipeline + frontend | P1 | M3 | 13, 19 |
| 30 | Mutuals screenshot booster (P0 if the spike says so) | pipeline + frontend | P1 | M3 | 2, 3, 19 |
| 31 | LinkedIn connections CSV booster (P0 if the spike says so) | pipeline + frontend | P1 | M3 | 2, 19 |
| 32 | Debug overlay | frontend | P1 | M3 | 10 |
| 33 | Pitch, rehearsal and demo-day checklist | demo | P0 | M4 | M3 |
| 34 | Build in Public posts | demo | P0 | M4 | — |
| 35 | Tracker | — | — | — | — |

Milestones: **M1** Foundations + spike (Sat 3 PM) · **M2** End-to-end (Sun 2 AM) · **M3** Feature freeze (Sun 10 AM) · **M4** Submit (Sun 4 PM).
