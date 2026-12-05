# Bridge — HackAI 3.0 docs

**Bridge** (working name): you say a goal out loud, and it finds the right person to reach, a warm path to them through people you know, and the messages to send at each step. Every link in the path comes with a public source. Nobody imports contacts, and the product does not depend on other users joining.

Dec 5, 2026 · @Mars · Submission Sunday Dec 6, 4:00 PM

## Files

| File | What's in it | Who reads it most |
|---|---|---|
| [01-plan.md](01-plan.md) | Overview, what's scored, scope, implementation tasks, timeline, roles | Everyone |
| [02-demo-and-story.md](02-demo-and-story.md) | Demo prep, 4-minute script, fallbacks, Build in Public, risks, judge Q&A | Story and demo |
| [03-architecture.md](03-architecture.md) | Pipeline, stack, process model, request lifecycle, run state machine, repo layout, design decisions log | Everyone building |
| [04-api-and-events.md](04-api-and-events.md) | HTTP routes, core types, SSE events, streaming server and client code, sample event trace | Frontend + infra |
| [05-pipeline.md](05-pipeline.md) | Runner, LLM wrapper, search, page reading, quote checking, steps 1–8 with prompts, entity resolution, graph, scoring | Pipeline + prompts |
| [06-frontend.md](06-frontend.md) | Screens, state machine and reducer, components, voice input, visual design | Frontend |
| [07-cache-ops-testing.md](07-cache-ops-testing.md) | Cache and replay, concurrency and budgets, errors, config, testing and eval, build order, demo-day ops, open questions | Infra + demo |

Diagrams exported from the original doc are in [`images/`](images/).

## The flow in one picture

![Bridge pipeline · 8 steps over a cache layer](images/image1.png)

1. **Goal + profile:** voice or text, plus A's name and links
2. **Target spec:** the LLM turns the goal into who to reach
3. **Find targets:** web search, shortlist of 5–8 Ds
4. **Extract circles:** A's side and D's side, every edge sourced
5. **Meet in the middle:** A → B → D, plus company-level paths
6. **Confirm:** the user taps yes or no and records a voice note
7. **Rank:** goal fit × the weakest link
8. **Messages:** the ask to B, a forwardable blurb, the opener for D

Under all of it, a **cache** stores every step by (A, goal) so runs can be replayed at demo speed.

## Naming used throughout

| Letter | Meaning |
|---|---|
| **A** | The user |
| **B** | The person who introduces A (someone A knows) |
| **C** | A second person in between, only in two-hop paths (P1) |
| **D** | The target: the person who can say yes to the goal |

## Ground rules (the non-negotiables)

1. **A source for every link.** Every edge shown must have a URL and a quote that a code check found on that page. No quote, no edge.
2. **The AI never sends anything.** The user approves and sends every message.
3. **No LinkedIn scraping, no contact imports, no OAuth** in the core flow.
4. **Fix prompts and sources, never the output.** Nothing in the demo is hard-coded.
5. **Feature freeze Sunday 10 AM.** P1 tasks only once all P0 tasks are done.
