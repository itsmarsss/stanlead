# AGENTS.md — instructions for coding agents

You're helping build **Bridge** at a 22-hour hackathon (HackAI 3.0, submit Sun Dec 6, 4 PM). Bridge takes a spoken goal, finds the right person to reach, a warm path to them through people the user knows (every link backed by a public source), and writes the messages for each step.

The spec is in `dev/docs/`. **The spec is the source of truth.** If code and spec disagree, ask, or fix the code; if the spec is wrong, update it and add an entry to `dev/DECISIONS.md`.

## Before you start a task

1. Find the task in `dev/BACKLOG.md`. If it isn't there, add it.
2. Read the spec section the task links to. Don't skim `05-pipeline.md` for step 4; it's the riskiest code in the project.
3. Check `dev/DECISIONS.md` for anything newer than the spec.

## When you finish a task

1. Tick it in `dev/BACKLOG.md` (`[x]`) and fill in the "done" note if the task has one.
2. Add a line to `dev/DEVLOG.md` if anything notable happened (a bug, a surprise, a number like timing or hit rate).
3. Run `npm run typecheck && npm test` (once they exist). Don't leave the build broken on a shared branch.

## Non-negotiable rules

1. **No invented connections.** Every `Edge` must pass `acceptEdge()` in `lib/verify.ts` before it is stored, emitted or shown. Never bypass, loosen or "temporarily disable" this check. If recall is too low, fix prompts or sources.
2. **Never hard-code demo output.** No fake people, edges, paths or messages in app code. Fixtures live only in `eval/fixtures/` and are used only by tests and `/api/mock-run`.
3. **The UI never calls an LLM or search API.** Only server code under `lib/` does, and only through `llm()`, `search()` and `fetchPage()`, which go through the cache.
4. **Never cache a failure as a result.** `llm()` returning `null` is not cached; page failures are cached for 1 hour only.
5. **No LinkedIn fetching, no OAuth, no contact import, no auto-sending.** The user sends every message themselves.
6. **Secrets stay in `.env.local`.** Never commit keys, never log them, never put them in client code (no `NEXT_PUBLIC_` on anything secret).
7. **Respect the feature freeze** (Sun 10 AM). After it, only bug fixes, polish and demo prep.
8. **P0 before P1.** Don't start a P1 task while any P0 task is open unless the owner of that P0 says so.

## Stack and conventions

- **Next.js App Router + TypeScript (strict) + Tailwind.** Single page app in `app/page.tsx`, API routes in `app/api/`.
- **Every API route** starts with:
  ```ts
  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";
  ```
  (`better-sqlite3` is native and can't run on Edge.)
- **Layout** (see `dev/docs/03-architecture.md` § Repository layout):
  - `lib/steps/N-name.ts`: one pipeline step per file, implementing the `Step` contract.
  - `lib/prompts/name.ts`: one prompt per file, exporting `{ build(input): string, schema: ZodType }`. No prompt strings inline in steps.
  - `lib/graph.ts`, `lib/score.ts`, `lib/resolve.ts`, `lib/verify.ts`: **pure** functions, no network, no I/O. Unit-test them.
  - `lib/types.ts`, `lib/events.ts`: the contracts. Change them only together with the spec in `dev/docs/04-api-and-events.md`.
- **Validation:** zod for every API body, every LLM response and `process.env` (`lib/env.ts`).
- **Models:** never hard-code a model id; use `env.MODEL_FAST` / `env.MODEL_STRONG` via `llm({ tier })`. `temperature: 0` for extraction and scoring, `0.4` only for message writing.
- **Concurrency:** always go through the pools in `lib/limits.ts`; never `Promise.all` a list of network calls directly.
- **Time budgets:** steps write results into `snap` as they arrive and respect `ctx.signal`. Pass `signal` into every `llm()`, `search()` and `fetchPage()` call.
- **Events:** emit through `RunHandle.emit()` only. Every user-visible step does `ctx.progress(...)` so the research feed keeps moving.
- **Names in code:** A = user, B = introducer, C = second introducer (two-hop), D = target. Use these in variable names (`aId`, `bId`, `dIds`).
- **Style:** small functions, early returns, no classes except `RunHandle`. Comments explain *why*, not *what*. No dead code or commented-out blocks on shared branches.
- **Dependencies:** check the package list in `dev/docs/07-cache-ops-testing.md` before adding one. Prefer no new dependency.

## Commands (once the app is scaffolded)

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :3000 |
| `npm run build && npm start` | Production build (use this for demos) |
| `npm test` | Vitest unit tests (pure functions) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run eval` | Live eval over `eval/goals.json`: hallucination check, timings, demo-path check |
| `npm run mock` | Opens the app streaming `eval/fixtures/demo-trace.jsonl` (frontend dev without keys) |

## Git

- Work on your own branch, merge to `main` through a PR or a quick fast-forward once it runs.
- Small commits with clear messages: `step4: verify names near quote`, `ui: confirm card voice note`.
- Don't commit `data/bridge.db`, `.env.local`, `node_modules/`, or `eval/reports/`.

## Where to find things in the spec

| Need | File |
|---|---|
| Scope, tasks, timeline | `dev/docs/01-plan.md` |
| Demo script, fallbacks | `dev/docs/02-demo-and-story.md` |
| Process model, run states, repo layout, decisions D1–D13 | `dev/docs/03-architecture.md` |
| Routes, types, events, SSE code | `dev/docs/04-api-and-events.md` |
| Runner, llm, search, fetch, verify, steps 1–8, prompts, scoring | `dev/docs/05-pipeline.md` |
| Screens, reducer, components, voice | `dev/docs/06-frontend.md` |
| Cache/replay, budgets, config, tests, build order, demo-day ops | `dev/docs/07-cache-ops-testing.md` |
