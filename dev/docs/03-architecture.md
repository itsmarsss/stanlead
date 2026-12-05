# 03 · Architecture

This file and the ones after it specify how each part of Bridge works, in enough detail to build from directly. [01-plan.md](01-plan.md) covers scope, timeline and roles; these cover the system.

## Pipeline

![Bridge pipeline · 8 steps over a cache layer](images/image1.png)

| # | Step | File | Model calls | Budget | Output |
|---|---|---|---|---|---|
| 1 | Profile and goal | `1-profile.ts` | 1 fast | 8 s | `aboutA`, normalised goal, aliases, style samples |
| 2 | Target spec | `2-spec.ts` | 1 strong | 12 s | roles, org types, example orgs, queries |
| 3 | Candidates | `3-candidates.ts` | ~15 fast + 1 strong | 25 s | 5–8 scored Ds with sources |
| 4 | Circles | `4-circles.ts` | ~45 fast | 40 s | verified edges around A and each D |
| 5 | Paths | `5-paths.ts` | 0–20 fast | 5 s | merged people, candidate paths, confirm cards |
| 6 | Confirm | `6-confirm.ts` | 1 fast per voice note | user | closeness per B, shared context |
| 7 | Rank | `7-rank.ts` | 1 strong | 15 s | top 5 paths with "why" |
| 8 | Messages | `8-messages.ts` | 3 fast (hooks) + 3 strong | 25 s per path | 3 messages per top-3 path |

Phase 1 target: about 80 s live, about 25 s replayed. Rough cost per live run: about 70 fast calls × 4k tokens + about 10 strong calls × 6k tokens ≈ **340k tokens**.

## Process model

```
Browser (Chrome)                     Next.js server (one Node process, `npm start`)
────────────────                     ─────────────────────────────────────────────
page.tsx  ── POST /api/run ───────▶  route.ts ──▶ registry.start(runId)
  useReducer ◀── SSE (phase 1) ────           └─▶ runner.phase1()  steps 1–6a
                                                        │  search / fetch / llm
                                                        ▼  (through cache.ts)
  ConfirmCards                                    status = awaiting_confirm
      │                                                 │
      └── POST /api/run/:id/confirm ──▶  runner.phase2()   steps 6b–8
  useReducer ◀── SSE (phase 2) ────
                                     data/bridge.db  (kv, runs, run_events)
```

- **One process, one runner per run.** No queues or workers. A run starts inside the request that kicked it off, but the work is **not tied to the response**: the runner writes events to the run registry, and the HTTP response is just one subscriber. If the browser disconnects, the run keeps going.
- **The browser only talks to the API routes.** The runner is the only code that calls web search or the LLM. The UI never calls an LLM or search directly.
- **The cache sits in front of every external call.** On a cache hit for a whole run, the API route replays stored events and the runner isn't involved.
- All routes declare `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`. `better-sqlite3` is a native module and cannot run on the Edge runtime.
- The registry lives on `globalThis.__bridgeRuns` so it survives hot reloads in dev.

## Request lifecycle

A run is two HTTP streams with the user in between. The first stream researches and ends by asking the user to confirm who they know. The second ranks the paths and writes the messages.

![Request lifecycle · two streamed phases](images/image3.png)

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as API route
  participant C as Cache (SQLite)
  participant R as Runner
  participant W as Web search / pages
  participant L as LLM
  UI->>API: POST /api/run {profile, goal, mode:auto}
  API->>C: find pinned or latest completed run by run_key
  alt cache hit and mode != live
    C-->>API: stored phase-1 events
    API-->>UI: re-emit events (compressed timing)
  else miss
    API->>R: start steps 1-5
    R->>W: search, fetch
    R->>L: extract + score
    R->>C: save every call
    R-->>UI: SSE events (step.*, candidate.found, edge.found)
    R-->>UI: confirm.request {cards}
  end
  Note over UI: user confirms
  UI->>API: POST /api/run/:id/confirm {confirmations}
  API->>R: resume steps 6-8
  R->>L: rank + write
  R-->>UI: path.ranked, messages.ready ×3, run.completed
  R->>C: save run log
```

Dashed arrows in the image are streamed responses.

## Run state machine (server)

```
created ─▶ phase1_running ─▶ awaiting_confirm ─▶ phase2_running ─▶ completed
               │   ▲                  │                  │
               │   └──── rerun ───────┤                  │
               ▼                      ▼                  ▼
            failed                 expired             failed
```

| Status | Entered when | Requests allowed |
|---|---|---|
| `created` | `POST /api/run` accepted | — |
| `phase1_running` | Runner starts step 1 (or step 3/4 on a rerun) | `GET …/events`, `POST …/rerun` (aborts and restarts) |
| `awaiting_confirm` | `confirm.request` emitted | `POST …/confirm`, `POST …/rerun` |
| `phase2_running` | `POST …/confirm` accepted | `GET …/events` |
| `completed` | `run.completed` emitted | `POST /api/messages`, `GET`, `POST …/pin` |
| `failed` | A non-recoverable error | `GET` |
| `expired` | 30 min in `awaiting_confirm` | `POST …/confirm` (rebuilds the run from its snapshot) |

`POST …/confirm` in any status other than `awaiting_confirm` or `expired` returns **409**.

### Run snapshot

Everything phase 2 needs is in the snapshot, so phase 2 can rebuild a run from the database alone (after a server restart, or after `expired`). Write it to `runs.snapshot` at the end of every step.

```ts
type RunSnapshot = {
  id: string; runKey: string; status: RunStatus; sourceRunId?: string;   // set on replays
  profile: Profile; goal: string;
  normalized?: { aboutA: string; goal: Goal; aliases: string[]; orgs: string[];
                 isTechnical: boolean; styleSamples: string[] };
  spec?: TargetSpec;
  mentions: Mention[];                 // raw people sightings before resolution
  candidates: Candidate[];
  people: Record<string, Person>;      // after resolution (stable ids)
  edges: Edge[];                       // verified only
  provisionalPaths: Path[];            // from step 5
  cards: ConfirmCard[];
  confirmations?: Confirmation[];
  parsedNotes?: Record<string, ParsedNote>;
  paths?: Path[];                      // ranked top 5
  messages: Record<string, Messages>;  // pathId -> messages
  hooks: Record<string, Hook[]>;       // D id -> hooks
  stepTimings: Partial<Record<StepId, number>>;
  rejected: RejectedEdge[];            // for eval and the debug overlay
  retriedCandidates?: boolean; brainDumpUsed?: boolean;
};
```

## Run registry and event bus (`lib/registry.ts`)

```ts
type Subscriber = (e: RunEvent) => void;

export class RunHandle {
  events: RunEvent[] = [];           // all events, both phases
  subs = new Set<Subscriber>();
  abort = new AbortController();
  startedAt = Date.now();
  phase: 1 | 2 = 1;
  constructor(public snap: RunSnapshot) {}

  emit(e: DistributiveOmit<RunEvent, "seq" | "t">) {
    const ev = { ...e, seq: this.events.length, t: Date.now() - this.startedAt } as RunEvent;
    this.events.push(ev);
    db.insertEvent(this.snap.id, this.phase, ev);   // run_events table
    for (const s of this.subs) s(ev);
  }

  subscribe(after: number, fn: Subscriber) {
    for (const ev of this.events) if (ev.seq > after) fn(ev);   // catch up first
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
}

const g = globalThis as any;
export const registry: Map<string, RunHandle> = (g.__bridgeRuns ??= new Map());
```

- `seq` is **global across both phases** (it doesn't restart at 0 in phase 2), so a single `after` cursor is enough to re-attach.
- A run is removed from the registry 1 hour after `completed` or `failed`. After that, `GET /api/run/:id/events` replays from the `run_events` table.

## Repository layout

One Next.js app. Server-only code lives in `lib/`, each pipeline step is one file in `lib/steps/`, and the UI never calls an LLM or search directly.

```
bridge/
├─ app/
│  ├─ page.tsx                       # single-page app, renders by run state
│  ├─ state.ts                       # UI reducer (see 06-frontend.md)
│  ├─ api/run/route.ts               # POST: start or replay a run, streams SSE
│  ├─ api/run/[id]/route.ts          # GET: full run snapshot (reload, debugging)
│  ├─ api/run/[id]/events/route.ts   # GET: re-attach to a run's event stream
│  ├─ api/run/[id]/confirm/route.ts  # POST: confirmations, resumes the run
│  ├─ api/run/[id]/rerun/route.ts    # POST: re-run from step 3 (spec edit) or 4 (brain-dump)
│  ├─ api/run/[id]/pin/route.ts      # POST: pin a run as a demo
│  ├─ api/demo/[label]/route.ts      # GET: profile + goal of a pinned run
│  ├─ api/mock-run/route.ts          # GET: streams eval/fixtures/demo-trace.jsonl (frontend dev)
│  └─ api/messages/route.ts          # POST: regenerate messages for one path
├─ lib/
│  ├─ llm.ts                         # OpenRouter client, JSON mode, retries, model tiers
│  ├─ search.ts                      # search provider(s), dedupe, cached
│  ├─ fetchPage.ts                   # fetch + Readability, size cap, cached
│  ├─ verify.ts                      # text normalisation, verifyQuote, nameOnPage
│  ├─ cache.ts                       # SQLite key-value store, run snapshots, run events
│  ├─ registry.ts                    # live runs, event bus
│  ├─ runner.ts                      # runs steps in order, emits events, pause/resume
│  ├─ replay.ts                      # re-emits stored runs
│  ├─ sse.ts                         # server-side SSE response helper
│  ├─ limits.ts                      # shared concurrency pools
│  ├─ events.ts                      # SSE event types + emit helper
│  ├─ types.ts                       # Person, Edge, Path, Run, ...
│  ├─ resolve.ts                     # entity resolution (same person, many names)
│  ├─ graph.ts                       # meet-in-the-middle + company fallback
│  ├─ score.ts                       # fit, link strength, path score
│  ├─ env.ts                         # zod-validated process.env
│  ├─ client/sse.ts                  # browser-side stream reader
│  ├─ prompts/                       # one .ts per prompt: { build(input), schema }
│  └─ steps/
│     ├─ 1-profile.ts                # normalise goal + A's links
│     ├─ 2-spec.ts                   # target spec
│     ├─ 3-candidates.ts             # find + score Ds
│     ├─ 4-circles.ts                # A's circle + each D's circle
│     ├─ 5-paths.ts                  # resolve + meet in the middle
│     ├─ 6-confirm.ts                # build cards, pause for the user, parse notes
│     ├─ 7-rank.ts                   # score + explain
│     └─ 8-messages.ts               # message chain for the top paths
├─ components/                       # GoalInput, VoiceButton, ResearchFeed, ConfirmCard, PathCard, ...
├─ eval/                             # test goals, fixtures, hallucination checker, runner script
└─ data/bridge.db                    # SQLite cache (gitignored)
```

### Module ownership

| Module | Owns | Depends on |
|---|---|---|
| `llm.ts` | All model calls, JSON parsing, retries, token logging | OpenRouter, `cache.ts`, `limits.ts` |
| `search.ts` / `fetchPage.ts` | All network reads of the public web | Search API, Jina, `cache.ts` |
| `verify.ts` | Whether a quote and names are really on a page | nothing (pure) |
| `registry.ts` / `runner.ts` | Step order, event emission, pausing at step 6, resuming, budgets | `steps/*`, `events.ts`, `cache.ts` |
| `steps/*` | One transformation each: typed input → typed output | `llm`, `search`, `fetchPage`, `verify`, `graph`, `score`, `resolve` |
| `graph.ts` / `score.ts` / `resolve.ts` | Pure functions, no network, unit-testable | `verify.ts` (normalisation) |
| `types.ts` / `events.ts` | API and event contracts | — |

## Design decisions log

The original tech design contradicted itself or left gaps in these places. Each has been resolved as below, and the rest of these docs follow these answers.

| # | Issue | Decision |
|---|---|---|
| D1 | The plan said link strength was "confirmed + note = 3, confirmed = 2, public = 1" and company paths ×0.6. The tech design set strength from the buttons and gave company links a fixed 0.35. | **The tech design wins.** The buttons set closeness and the voice note adjusts it. Company link = 0.35, no extra ×0.6. The plan has been updated. |
| D2 | "The client re-attaches with `GET /api/run/:id`", but that route returns a JSON snapshot, not a stream. | Added **`GET /api/run/:id/events?after=<seq>`**, which replays stored events after `seq` and then follows live ones. |
| D3 | The run pauses between two HTTP requests, but nothing said where it lives meanwhile. | An in-memory **run registry** (on `globalThis`) holds live runs. Events and the snapshot are also written to SQLite, so phase 2 can resume after a server restart. |
| D4 | Vercel was listed as the backup host, but a local SQLite file doesn't work on serverless, and a paused run needs one long-lived process. | **Vercel is not a real backup.** Backups are a second laptop running `npm start` with a copy of `bridge.db`, and the recorded video. If a hosted URL is ever needed, use one always-on VM (Railway or Fly) with a volume. |
| D5 | `findPaths` can return `[A, D]` (A is already publicly connected to D), but the message chain assumes a B. | New path kind **`"known"`**. Messages: only `toD`, written as a re-connection. |
| D6 | "Full names only; skip handles", but creators are often known by their handle. | **A and each D also match on their aliases** (@handles, channel names). Everyone else still needs a full name. |
| D7 | `Edge.side: "A" \| "D"`, but one page can count for both sides. | Removed `side`. Edges record **`foundVia: string[]`** (query ids that surfaced the page), for debugging only. The graph doesn't care which side an edge came from. |
| D8 | `Person.id = slug(name@org)`, but resolution merges people, and org is often unknown at first sight. | Every sighting gets a temporary **mention id**. After resolution, each cluster gets a stable id and every edge is remapped. |
| D9 | The page date was fed to the extractor without saying where it comes from. | Order: search API's published date → `article:published_time` meta → JSON-LD `datePublished` → `<time datetime>` → `"unknown"`. |
| D10 | Hold-to-talk with `continuous: false` stops at the first pause. | **`continuous: true`**, and `stop()` when the button is released. |
| D11 | Editing a spec chip re-runs step 3 while phase 1 may still be streaming. | Editing a chip **aborts** the current phase 1 and calls `POST /api/run/:id/rerun { fromStep: "candidates", spec }`, which streams a new phase 1 starting at step 3. |
| D12 | Search results will include LinkedIn, Instagram and TikTok pages, which return login walls. | `fetchPage` **skips linkedin.com** (a policy choice, see judge Q&A) and uses **Jina Reader** for x.com, instagram.com, tiktok.com and youtube.com. If that fails too, the search snippet stands in as the page text (and is still quote-checked). |
| D13 | Nothing happens if the user never confirms. | The run stays in `awaiting_confirm` for 30 minutes, then becomes `expired`. It can still be confirmed later from the snapshot. |
