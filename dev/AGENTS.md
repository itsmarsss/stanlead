# AGENTS.md — instructions for coding agents

You're helping build **StanLead** at a hackathon (HackAI 3.0, submit **Sun Dec 6, 4 PM**). StanLead takes a goal, finds the person who can say yes, shows the people around them (every link backed by a quote-checked public source), lets the user **tap the ones they know**, then writes the path, things to talk about and the messages, and makes a **Path Card** a friend can vouch on by voice.

The spec is in `dev/docs/` (v3, recognition flow). **The spec is the source of truth.** If code and spec disagree, fix the code or ask. If the spec is wrong, update it in the same PR and add a decision to `dev/DECISIONS.md`.

## How work is organised

- **The backlog is GitHub issues** (`gh issue list --label agent-ready`). The pinned tracker issue lists everything by milestone.
- Every issue has: Why, What to build, Interfaces, Files, Acceptance criteria, How to verify, Out of scope, Gotchas, and the Spec sections it implements. **Read the linked spec sections before writing code.**
- Labels: `P0` / `P1`, a `track:*` label, `critical-path`, `agent-ready` (fully scoped for an agent), `needs-human` (a person has to do it).

## Before you start an issue

1. Check its **Depends on** list. If a dependency isn't merged, either build against the interface it defines (stubs and fixtures exist for this) or pick another issue.
2. Assign yourself: `gh issue edit <n> --add-assignee @me`.
3. Branch from `main`: `git checkout -b <n>-<short-slug>`.

## When you finish

1. `pnpm typecheck && pnpm test` pass. Run the issue's own "How to verify" steps.
2. Open a PR whose body starts with `Closes #<n>`, then says what changed and how you verified it (paste the command output that proves the acceptance criteria).
3. If anything notable happened (a bug, a surprise, a measured number), add a line to `dev/DEVLOG.md` in the same PR.

## Git conventions

- **Commit messages are one line:** `<type>: <what changed>`, about 60 characters max, no body. Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.
- **No AI attribution lines** in commits or PRs (no `Co-Authored-By: Claude…`, no "Generated with…").
- Commit real chunks of finished work, not every small edit.
- Never commit `.env.local`, `data/`, `node_modules/`, `eval/reports/` or `spike/.cache/`.

## Non-negotiable rules

1. **No invented connections.** Every `Edge` (and every org-ring entry) passes `acceptEdge()` / the org-evidence check in `lib/verify.ts` before it's stored, emitted or shown. Never bypass, loosen or "temporarily disable" this. If recall is too low, fix prompts or sources. The one exception is D60: a name from a fetched page that failed only the org check (or the per-page cap) may be listed as **seen**, labelled unverified, with its quote; it is never a person, drawn, scored, counted or in a path, and a tap runs the known-name check.
2. **Paths only go through people the user tapped.** Suggestions ("we think you know them") never create a path by themselves.
3. **Never hard-code demo output.** No fake people, edges, paths or messages in app code. Fixtures live only in `eval/fixtures/` and are used only by tests, `/api/mock-run` and the `demo` mock card.
4. **The UI never calls an LLM or a search API.** Only server code in `lib/` does, through `llm()`, `search()` and `fetchPage()`, which go through the cache.
5. **Never cache a failure as a result.** `llm()` returning `null` is not cached; page failures are cached for 1 hour only.
6. **Never request a linkedin.com page.** LinkedIn search results (title + snippet) are allowed, through `lib/linkedin.ts`. No OAuth, no contact import, no auto-sending.
7. **Secrets stay in `.env.local`** (or the host's env settings). Never commit or log keys. Never prefix a secret with `NEXT_PUBLIC_`.
8. **Respect the feature freeze** (Sun 10 AM): after it, only bug fixes, polish and demo prep. **P0 before P1.**

## Stack and conventions

- **Next.js App Router + TypeScript (strict) + Tailwind**, Node 20. The app is `app/page.tsx` (input → orbit → results); the Path Card is `app/c/[id]/page.tsx`.
- **Every API route** starts with:
  ```ts
  export const runtime = "nodejs";
  export const dynamic = "force-dynamic";
  ```
- **Contracts:** `lib/types.ts` and `lib/events.ts` are complete from issue #1. Changes must be **additive** (new optional fields); say so in the PR.
- **Steps:** `lib/steps/N-name.ts`, one per file, implementing the `Step` contract. #6 creates them all as stubs; **replace only your own stub**.
- **Prompts:** `lib/prompts/name.ts`, each exporting `{ build(input): string, schema: ZodType }`. No prompt strings inline in steps.
- **Pure modules** (no network, no I/O, unit-tested): `verify.ts`, `people.ts`, `graph.ts`, `score.ts`, `linkedin.ts`, `client/receipt.ts`.
- **Validation:** zod for every API body, every LLM response and `process.env` (`lib/env.ts`, validated lazily so mock mode needs no keys).
- **Models:** never hard-code a model id; use `llm({ tier: "fast" | "strong" })`. `temperature: 0` for extraction and scoring, `0.4` only for message writing.
- **Concurrency:** always use the pools in `lib/limits.ts`. Never `Promise.all` a list of network calls directly.
- **Timeouts:** steps write results into `snap` **as they arrive** and pass `ctx.signal` into every `llm()`, `search()` and `fetchPage()` call.
- **Events:** emit only through `RunHandle.emit()`. Long steps call `ctx.progress(...)` so the feed keeps moving.
- **Names in code:** A = user, B = introducer, D = target (`aId`, `bId`, `dId`).
- **Database:** the whole schema is in `lib/db.ts` (#3). Don't add tables elsewhere.
- **Style:** small functions, early returns, no classes except `RunHandle` and `PeopleIndex`. Comments explain *why*, not *what*. No dead code or commented-out blocks.
- **Dependencies:** see the package list in `dev/docs/07-cache-ops-testing.md`. Prefer no new dependency; justify one in the PR.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server on :3000 |
| `pnpm build && pnpm start` | Production build (use this for demos) |
| `pnpm test` | Vitest unit tests |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm cli --goal "…" --about "…" [--know "Name"]` | Headless run in the terminal (#6) |
| `pnpm eval` | Live eval over `eval/goals.json` (~280k tokens per goal: **ask before running it on many goals**) |
| Open `/?mock=1` | The app against the recorded event streams (no keys needed) |

## Where to find things in the spec

| Need | File |
|---|---|
| Scope, milestones, issue map, timeline | `dev/docs/01-plan.md` |
| Demo script, real users, risks | `dev/docs/02-demo-and-story.md` |
| Process model, hosting, run states, snapshot, repo layout | `dev/docs/03-architecture.md` |
| Routes, types, events, SSE code, client API | `dev/docs/04-api-and-events.md` |
| Runner, llm, search, pages, verify, steps 1–8, prompts, people index, graph, scoring | `dev/docs/05-pipeline.md` |
| Screens, reducer, orbit view, receipts, voice, card pages | `dev/docs/06-frontend.md` |
| Database, replay, hosting, timeouts, config, tests, eval, demo-day ops | `dev/docs/07-cache-ops-testing.md` |
| Decisions after v2 | `dev/DECISIONS.md` |
