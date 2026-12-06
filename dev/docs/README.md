# StanLead — HackAI 3.0 docs

**StanLead** (working name): say a goal, and it finds the person who can say yes. It shows you the people around them, each linked by a public source, and you tap the ones you know. One tap becomes a warm path, things to talk about, the messages for each step, and a Path Card your friend can vouch on with their voice.

> **The insight:** you already know someone who knows them. You just can't remember who. Recall is hard; recognition is easy.

Spec **v3 (recognition flow)**, Sat Dec 5, 2026. **Work is tracked in [GitHub issues](https://github.com/itsmarsss/hackaistan3.0/issues).** Start with the pinned tracker issue. Each issue links to the section of these docs it implements.

## Files

| File | What's in it | Read it if you're on |
|---|---|---|
| [01-plan.md](01-plan.md) | Overview, what's scored, scope, milestones and issues, ranking summary, timeline, roles | Everyone |
| [02-demo-and-story.md](02-demo-and-story.md) | 4-minute script, real users, Build in Public, risks, judge Q&A | Story and demo |
| [03-architecture.md](03-architecture.md) | The flow, process model, hosting, lifecycle, run states, snapshot, registry, repo layout, decisions D1–D13 | Everyone building |
| [04-api-and-events.md](04-api-and-events.md) | Routes, types, SSE events, streaming code, client API, sample trace | Frontend + infra |
| [05-pipeline.md](05-pipeline.md) | Runner, LLM, search, LinkedIn results, pages, quote checks, steps 1–8 with prompts, people index, graph, scoring | Pipeline + prompts |
| [06-frontend.md](06-frontend.md) | Screens, state, reducer, components, the orbit view, receipts, voice, Path Card pages, visual design | Frontend |
| [07-cache-ops-testing.md](07-cache-ops-testing.md) | Database, replay, hosting, limits and timeouts, errors, config, spike, eval, unit tests, milestones, demo-day ops | Infra + demo |
| [08-personal-crm.md](08-personal-crm.md) | Design: StanLead as a personal CRM; Save and Scout capture (D51; backend slice built) | Product + backend |

Decisions **D14 onwards** are in [../DECISIONS.md](../DECISIONS.md). The diagrams in [`images/`](images/) are from the v2 plan and are **out of date**. The mermaid diagrams in these docs are current.

## The flow

```mermaid
flowchart LR
  G[Goal + one line about you] --> S[Target spec]
  S --> T[3 targets, each sourced]
  T --> O[Orbit: people around each target]
  A[Your public footprint] -. suggests .-> O
  O --> K[You tap who you know + voice note]
  K --> R[Rank: fit × weakest link]
  R --> M[Things to talk about + messages in your voice]
  M --> C[Path Card: friend vouches → target books on Stan]
  R -. no path .-> E[Earn a link]
```

**Phase 1** (research) streams people onto the orbit screen, and the user taps while it runs. **Phase 2** (paths) starts when they press **Find my path**.

## Naming used throughout

| Letter | Meaning |
|---|---|
| **A** | The user |
| **B** | The person who introduces A: someone A tapped in the orbit |
| **D** | The target: the person who can say yes to the goal |

(v2's C, the second person in a two-hop path, is cut.)

## Ground rules

1. **A source for every link.** Every edge shown has a URL and a quote that a code check found on that page.
2. **Only the user says who they know.** Paths only go through people the user tapped. Suggestions are only suggestions.
3. **The AI never sends anything.** The user copies messages or shares the Path Card.
4. **Never open LinkedIn pages.** Search-result snippets only. No OAuth, no imports in the core flow.
5. **Fix prompts and sources, never the output.** Nothing in the demo is hard-coded.
6. **Feature freeze Sunday 10 AM.** P1 issues only once every P0 is done.
