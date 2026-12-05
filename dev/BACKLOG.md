# Backlog

Status: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (say why).
Put your name in **Owner** when you start. Task numbers (T1–T12) match [docs/01-plan.md](docs/01-plan.md#implementation-tasks); build order (F0, B1…) matches [docs/07 § Build order](docs/07-cache-ops-testing.md#build-order).

Roles: **PL** pipeline lead · **FE** frontend lead · **PI** prompts and infra · **SD** story and demo.

---

## P0 — core flow

### F0 · Contracts and mock stream (PI, hour 0–1) — unblocks the frontend
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | Scaffold Next.js (App Router, TS strict, Tailwind), `.gitignore` (`data/`, `.env.local`, `eval/reports/`) | | 03 § Repository layout |
| [ ] | `lib/types.ts` and `lib/events.ts` exactly as in the spec | | 04 § Core types, § SSE events |
| [ ] | `eval/fixtures/demo-trace.jsonl`: a hand-written full run (phase 1 + phase 2) | | 04 § Sample event trace |
| [ ] | `GET /api/mock-run` streaming the fixture with its `t` timings; `npm run mock` | | 04 § Routes |
| [ ] | `lib/client/sse.ts` stream reader + test for split frames | | 04 § Client |

### B1 · T1 — LLM wrapper and cache (PI) · 1 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `lib/env.ts` (zod-validated env) + `dev/env.example` copied to `.env.local` | | 07 § Configuration |
| [ ] | `lib/cache.ts`: schema, `cacheKey`, `get/put` with `expires_at`, WAL | | 07 § Schema |
| [ ] | `lib/limits.ts` pools | | 05 § Runner |
| [ ] | `lib/llm.ts`: tiers, JSON mode, zod validation, retry with error, fence stripping, `noJsonMode`, debug events | | 05 § LLM wrapper |
| [ ] | Pick `MODEL_FAST` and `MODEL_STRONG` on OpenRouter; test on 3 goals; write choice in DEVLOG | | |
| [ ] | **Done when:** one script call returns valid JSON from both tiers | | |

### B2 · T3 — search, page reading, verification (PL) · 1.5 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `lib/search.ts`: provider adapters (Exa / Tavily / Brave), URL canonicalisation, blocklist, sticky fallback | | 05 § Web search |
| [ ] | `lib/fetchPage.ts`: fetch + 2 MB cap + Readability + date extraction + Jina + snippet fallback + cleaning | | 05 § Page reading |
| [ ] | `lib/verify.ts`: `norm`, `verifyQuote`, `findName`, `acceptEdge` | | 05 § Quote verification |
| [ ] | Unit tests for `verify.ts` (all cases in 07 § Unit tests) | | 07 § Unit tests |
| [ ] | **Done when:** 10 queries in parallel return clean text in under 15 s | | |

### B3 · T2 — runner, registry, SSE, replay (PI) · 2 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `lib/registry.ts` (`RunHandle`, `globalThis` registry) | | 03 § Run registry |
| [ ] | `lib/runner.ts`: `Step` contract, `runStep` with budgets, `phase1`, `phase2`, snapshot saves | | 05 § Runner |
| [ ] | `lib/sse.ts` + `POST /api/run`, `GET /api/run/:id`, `GET /api/run/:id/events` | | 04 § Server |
| [ ] | `POST /api/run/:id/confirm` (409 on wrong status), `POST /api/run/:id/rerun` | | 04 § Routes |
| [ ] | `lib/replay.ts` + `mode: auto/live/replay`, phase-2 matching | | 07 § Replay |
| [ ] | `POST /api/run/:id/pin`, `GET /api/demo/:label` | | 07 § Pinning |
| [ ] | **Done when:** a run streams step events; a second identical run replays from the cache in under 5 s | | |

### B4 · T4 + T5 — steps 1–3 (PI: 1–2, PL: 3) · 3 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `prompts/profile.ts` + `steps/1-profile.ts` (aliases from URL handles, style sample check) | | 05 § Step 1 |
| [ ] | `prompts/spec.ts` + `steps/2-spec.ts` (clean-up, `spec.ready`, template fallback) | | 05 § Step 2 |
| [ ] | T4 done when: 5 test goals (creator, job, investor, podcast, research) produce sensible specs | | |
| [ ] | `prompts/people.ts`, `prompts/fit.ts` + `steps/3-candidates.ts` (filters, batch scoring, retry with extra queries) | | 05 § Step 3 |
| [ ] | T5 done when: real, named people with a source URL and fit reason for 4 of 5 test goals | | |

### B5 · T6 + T7 — step 4, the critical one (PL) · 5 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | 10 fixture pages in `eval/fixtures/pages/` + hand-labelled `edges.json` | | 07 § Testing |
| [ ] | `prompts/edges.ts` with focal names and aliases | | 05 § Step 4 |
| [ ] | `steps/4-circles.ts`: queries, priority queue, page caps, cross-circle URL dedupe, `acceptEdge`, `orgEvidence` | | 05 § Step 4 |
| [ ] | `score.ts`: `RELATION_WEIGHT`, `recency`, `edgeConfidence` | | 05 § Scoring |
| [ ] | T6 done when: 0 invented edges on the 10 fixture pages; recall finds the demo path | | |
| [ ] | T7 done when: A's circle has 15+ people for a teammate; demo D's circle includes the known bridge | | |

### B6 · T7 + T8 — resolution, graph, step 5 (PL) · 2.5 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `lib/resolve.ts` (seeds, union-find, nicknames, initials, LLM pass, stable ids) + tests | | 05 § Entity resolution |
| [ ] | `lib/graph.ts` (`findPaths` with known/direct/company/two-hop, `chooseCards`) + tests | | 05 § Graph |
| [ ] | `steps/5-paths.ts` (remap, `people.merged`, provisional rank, empty state) | | 05 § Step 5 |
| [ ] | Brain-dump rerun (`fromStep: "circles"`, once per run) | | 05 § Empty state |
| [ ] | T8 done when: demo goal returns the known path in the top 3 | | |

### B7 · T10 — steps 6–8 and messages (PI) · 2.5 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `prompts/note.ts` + `steps/6-confirm.ts` (closeness, `sharedContext` check, `willingToAsk`) | | 05 § Step 6 |
| [ ] | `score.ts`: `aToB`, `publicStrength`, `scorePath`, `pickTop` + worked-example test | | 05 § Scoring |
| [ ] | `prompts/why.ts` + `steps/7-rank.ts` (template fallback, weakest-link label) | | 05 § Step 7 |
| [ ] | `prompts/hooks.ts`, `prompts/messages.ts` + `steps/8-messages.ts` (variants: known, company, tone) | | 05 § Step 8 |
| [ ] | `unknownProperNouns` check + one regenerate + `flagged` | | 05 § After generation |
| [ ] | `POST /api/messages` (regenerate, paths 4–5 on demand) | | 04 § Routes |
| [ ] | T10 done when: a teammate reads them and says they'd send them as written | | |

### F1–F4 · T9 — UI (FE) · 5 h — build against `/api/mock-run` first
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `app/state.ts` reducer + side effects in `page.tsx`, URL sync, reconnect | | 06 § State, § Reducer |
| [ ] | F1 Input screen: `GoalInput`, `VoiceButton` (hold to talk, text fallback), `?demo=` prefill | | 06 § Voice capture |
| [ ] | F2 Researching: `StepStrip`, `SpecChips` (debounced rerun), `ResearchFeed`, `CandidateCard` | | 06 § Components |
| [ ] | F3 Confirming: `ConfirmCard` (buttons, keys 1/2/3, voice note), `BrainDump` for the empty state | | 06 § ConfirmCard |
| [ ] | F4 Ranking + Results: `PathGraph` (min 1.2 s), `PathCard`, `SourceChip`, `MessagePanel` | | 06 § Components |
| [ ] | Error screen with "Use cached demo"; `DebugOverlay` on `d` | | 06 § Screens |
| [ ] | Swap mock URL for `/api/run` once B3 lands | | |
| [ ] | T9 done when: full flow is clickable start to finish with streamed data | | |

### E1 · Eval harness (anyone) · 1.5 h
| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | `eval/goals.json` with the 5 test goals | | 07 § Test set |
| [ ] | `eval/run.ts`: live runs, auto-confirm, hallucination re-check, timings, demo-path check, report JSON | | 07 § Checks |
| [ ] | Human spot check of 10 edges → `eval/spotcheck.md` | | |

---

## Demo and story (SD) — runs alongside everything

| | Item | Owner | When |
|---|---|---|---|
| [ ] | Build in Public post #1 (selfie, private-room contest) | | Sat afternoon |
| [ ] | Post #2: the problem + why we dropped LinkedIn | | Sat evening |
| [ ] | Post #3: architecture diagram + "a source for every link" | | Sat late night |
| [ ] | Pick demo A (run step 4 on each teammate, biggest A circle wins) | | Sat ~11 PM |
| [ ] | Pick demo goal; verify a real path by hand | | Sat ~11 PM |
| [ ] | Post #4: first real path found (screen recording) | | Sun ~2 AM |
| [ ] | **Send the real ask to B** using generated messages; screenshot | | Sun ~2 AM |
| [ ] | Post #5: "we used our own tool" + reply | | Sun morning |
| [ ] | Cache + pin demo goal and 2 backups (creator, job) | | Sun by 10 AM |
| [ ] | Live-run 5 random goals, note timings, write filler line | | Sun morning |
| [ ] | Post #6: a bug we hit and fixed (rejected-edges overlay is good material) | | Sun ~1 PM |
| [ ] | Record 60-second fallback video | | Sun by 1 PM |
| [ ] | Rehearse the 4-minute script 3× with a timer | | Sun 1–3 PM |
| [ ] | Demo-day checklist (07 § Before the demo) complete | | Sun 3 PM |
| [ ] | Final post: 60-second demo, learnings, team | | **Sun 3:30 PM** |
| [ ] | Submit | | **Sun 4 PM** |

---

## P1 — only after every P0 is done and before Sun 10 AM

| | Item | Owner | Spec |
|---|---|---|---|
| [ ] | T11 Style matching: pass `styleSamples`; side-by-side with/without | | 05 § Step 8 |
| [ ] | T12a Two-hop paths (`ENABLE_TWO_HOP=1`), `toC` message | | 05 § Graph |
| [ ] | T12b "Send" button: `mailto:` or open D's profile URL | | 05 § After generation |
| [ ] | T12c LinkedIn mutuals helper extension (user-started, ≤10 profile views) | | 01 § Nice to have |

---

## Bugs / follow-ups

Add as found. Format: `- [ ] short description — who found it — where (file or screen)`.

-
