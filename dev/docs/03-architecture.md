# 03 · Architecture

Spec **v3 (recognition flow)**. This file and the ones after it specify how each part of StanLead works, in enough detail to build from directly. [01-plan.md](01-plan.md) covers scope, timeline and roles. Work is tracked in GitHub issues; each issue links back to the section it implements.

## The flow

```mermaid
flowchart LR
  subgraph P1[Phase 1 · research, streamed]
    G[Goal + one line about you] --> S[Target spec]
    S --> T[3 targets, each sourced]
    T --> O[Orbit: people around each target,<br/>every link quote-checked]
    AS[Your public footprint] -. suggests .-> O
  end
  O --> K[You tap who you know<br/>+ 5-second voice note]
  subgraph P2[Phase 2 · paths, streamed]
    K --> R[Rank: fit × weakest link]
    R --> M[Things to talk about +<br/>messages in your voice]
    R -. no path .-> E[Earn a link]
  end
  M --> C[Path Card: friend vouches by voice,<br/>target books a call on Stan]
```

| # | Step | File | Model calls | Timeout | Output |
|---|---|---|---|---|---|
| 1 | Profile | `1-profile.ts` | 1 fast | 8 s | `aboutA`, handles, booking URL, style samples |
| 2 | Target spec | `2-spec.ts` | 1 strong | 12 s | named targets, roles, orgs, queries |
| 3 | Targets | `3-targets.ts` | ≤12 fast + 1 strong | 20 s | 3 Ds with source + fit |
| 4 | Orbit | `4-orbit.ts` | ~40 fast | 40 s | people around each D (linked + org rings), suggestions, hooks |
| — | *taps* | `POST …/know` | 1 fast per voice note | user | closeness, shared context |
| 5 | Notes | `5-notes.ts` | 0–3 fast | 8 s | any unparsed voice notes |
| 6 | Rank | `6-rank.ts` | 1 strong | 12 s | top 5 paths with "why" |
| 7 | Messages | `7-messages.ts` | 3 strong (+ hooks if missing) | 30 s | talking points + 3 messages per top-3 path |
| 8 | Fallback | `8-fallback.ts` | 1 strong | 20 s | earn-a-link plan (only when no path) |

**Targets:** time to the first person on screen ≤ 35 s live (≈ 12 s replayed); phase 1 ≤ 75 s live; phase 2 ≤ 30 s. Rough cost per live run: about 60 fast calls × 4k tokens + about 6 strong calls × 6k tokens ≈ **280k tokens**.

## Process model

```
Phones (Path Card)          Browser (Chrome, demo laptop)
/c/[id]                     page.tsx — input → orbit → results
   │                           │  ▲ SSE (phase 1, phase 2)
   │                           │  │      POST /know (taps)
   ▼                           ▼  │
┌──────────────────────────────────────────────────────────────┐
│ One Next.js server process (Railway, one instance, HTTPS)     │
│  API routes ──▶ registry (live runs) ──▶ runner ──▶ steps      │
│                                         │ llm / search / fetch │
│                                         ▼ through cache.ts     │
│  /data (volume): bridge.db (cache, runs, events, cards), audio/│
└──────────────────────────────────────────────────────────────┘
          A local copy (pnpm start + a copy of bridge.db) = offline replay fallback
```

- **One process, one instance.** No queues, no workers, no separate services. A run starts inside the request that kicked it off, but **its work isn't tied to the response**: the runner writes events to the run registry, and the HTTP response is just one subscriber. If the browser disconnects, the run keeps going.
- **Hosted, not local** (D18). The live pipeline needs the internet anyway, Path Cards must open on other people's phones at any hour, and phones need HTTPS to record audio. Railway (or Fly) with one persistent volume at `/data`. The local copy only protects the **cached replay** when the venue Wi-Fi dies.
- **The browser only talks to the API routes.** The runner is the only code that calls web search or the LLM.
- **The cache sits in front of every external call.** On a cache hit for a whole run, the API route replays stored events and the runner isn't involved.
- All routes declare `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`. `better-sqlite3` is a native module and can't run on the Edge runtime.
- The registry lives on `globalThis.__bridgeRuns` so it survives hot reloads in dev.

## Request lifecycle

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as API routes
  participant R as Runner
  participant C as Cache (SQLite)
  participant W as Search / pages / LLM
  UI->>API: POST /api/run {profile, goal, mode:auto}
  API->>C: pinned or latest completed run with this run_key?
  alt cached and mode != live
    API-->>UI: re-emit stored phase-1 events (compressed timing)
  else live
    API->>R: phase 1
    R->>W: search, fetch, extract (cached)
    R-->>UI: target.found, person.near, person.suggested, stats …
  end
  UI->>API: POST /know {personId, closeness, voiceNote} (any number, during research)
  API->>R: store tap, parse note in background
  R-->>UI: research.done
  UI->>API: POST /paths {focusD}
  API->>R: phase 2 (stops research if still running)
  R-->>UI: path.ranked, messages.ready ×3 (or fallback.ready), run.completed
  UI->>API: POST /api/cards → bridge link
  Note over UI: B opens /c/[id]?k=… on their phone, records a vouch; D opens /c/[id], books
```

## Run state machine (server)

```
created ─▶ researching ─▶ ready ─▶ ranking ─▶ completed ─┐
                │            ▲          ▲                  │ (more taps → Find my path again)
                │            └──────────┴──────────────────┘
                └─(Find my path early: research stops)─▶ ranking
any ─▶ failed  (non-recoverable error)
```

| Status | Entered when | Allowed |
|---|---|---|
| `created` | `POST /api/run` accepted | — |
| `researching` | phase 1 starts | `GET …/events`, `POST …/know`, `POST …/paths` (stops research) |
| `ready` | `research.done` | `POST …/know`, `POST …/paths` |
| `ranking` | phase 2 starts | `GET …/events` (taps return 409) |
| `completed` | `run.completed` | `POST …/know`, `POST …/paths` (re-rank), `POST /api/messages`, `POST /api/cards`, `POST …/pin` |
| `failed` | a non-recoverable error | `GET` |

### Run snapshot

Everything phase 2 and the cards need is in the snapshot, so they work from the database alone (after a restart, or for a replay). It's written to `runs.snapshot` at the end of every step and after every tap.

```ts
type RunStatus = "created" | "researching" | "ready" | "ranking" | "completed" | "failed";

type RunSnapshot = {
  id: string; runKey: string; status: RunStatus; sourceRunId?: string;   // set on replays
  createdAt: number;
  profile: Profile; goal: string;
  normalized?: { aboutA: string; goal: Goal; aliases: string[]; handles: string[]; orgs: string[];
                 isCreator: boolean; styleSamples: string[]; bookingUrl?: string;
                 schools?: string[]; locations?: string[]; platforms?: string[]; topics?: string[] };   // world fields (D39)
  spec?: TargetSpec;
  targets: Target[];                                   // top 3
  people: Record<string, Person>;
  edges: Edge[];                                       // verified only
  near: Record<string, Near[]>;                        // dId -> people around them
  aLinked: Record<string, string>;                     // personId -> A–person edge id (A-side)
  suggested: Record<string, { dId: string; edgeId: string }[]>;
  knows: Record<string, Know>;
  dismissed: string[];
  parsedNotes: Record<string, ParsedNote>;
  hooks: Record<string, Hook[]>;                       // dId -> hooks
  focusD?: string;
  paths?: Path[];
  messages: Record<string, Messages>;                  // pathId, or pathId + "#generic"
  fallback?: Fallback;
  stats: RunStats;
  stepTimings: Partial<Record<StepId, number>>;
  rejected: RejectedEdge[];
  retriedTargets?: boolean;
  connections?: Connection[];   // A's LinkedIn connections (#31): name, company?, position?, connectedOn?, url?; never emails
  ownerKey?: string;            // whose network memory the run reads and writes (D40): sms:+1555… | web:host/path | name:first last
  partial?: { step: StepId; message: string };   // phase 2 stopped after ranking on a fatal model error (#79); paths kept
  places?: Places;              // shared places (D39): { found: personId -> Place[], shared: SharedPlace[] }
};
```

## Run registry and event bus (`lib/registry.ts`)

```ts
type Subscriber = (e: RunEvent) => void;

export class RunHandle {
  events: RunEvent[] = [];
  subs = new Set<Subscriber>();
  research = new AbortController();      // phase 1 only; aborted by Find my path
  phase1Done: Promise<void>;             // resolves when phase 1 returns
  startedAt = Date.now();
  phase: 1 | 2 = 1;
  constructor(public snap: RunSnapshot) {}

  get lastSeq() { return this.events.length - 1; }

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
export function getRun(id: string): RunHandle | undefined   // registry, else rebuild from the stored snapshot + events
```

- `seq` is **global across all phases**, so one `after` cursor is enough to re-attach.
- A run leaves the registry 1 hour after its last activity. After that, `getRun` rebuilds a handle from SQLite, so taps, re-ranks and cards still work.

## Repository layout

One Next.js app at the repo root. Server-only code in `lib/`, one pipeline step per file in `lib/steps/`, and the UI never calls an LLM or search directly.

```
app/
├─ page.tsx                         # the app: input → orbit → results
├─ state.ts                         # UI reducer (06-frontend.md)
├─ c/[id]/page.tsx                  # Path Card: bridge view (?k=) or target view
└─ api/
   ├─ run/route.ts                  # POST: start or replay; SSE phase 1
   ├─ run/[id]/route.ts             # GET: snapshot
   ├─ run/[id]/events/route.ts      # GET: re-attach (SSE)
   ├─ run/[id]/know/route.ts        # POST: tap / untap / dismiss
   ├─ run/[id]/paths/route.ts       # POST: phase 2 (SSE)
   ├─ run/[id]/pin/route.ts         # POST: pin as a demo
   ├─ demo/[label]/route.ts         # GET: profile + goal of a pinned run
   ├─ messages/route.ts             # POST: regenerate / paths 4–5
   ├─ cards/route.ts                # POST: create · GET ?runId&pathId: lookup
   ├─ cards/[id]/route.ts           # GET: public card
   ├─ cards/[id]/vouch/route.ts     # POST: multipart vouch
   ├─ cards/[id]/audio/route.ts     # GET: audio with Range
   ├─ cards/[id]/accept/route.ts    # POST: target booked
   ├─ health/route.ts               # GET
   └─ mock-run/route.ts             # GET ?phase=1|2 (dev)
lib/
├─ env.ts            # zod-validated env (lazy, so mock mode runs without keys)
├─ db.ts             # SQLite connection + migrations (all tables)
├─ cache.ts          # kv get/put, run snapshots, run events
├─ limits.ts         # shared concurrency pools
├─ llm.ts            # OpenRouter, JSON mode, retries, tiers
├─ search.ts         # providers, site: handling, canonical URLs, snippet-only domains
├─ linkedin.ts       # parseLinkedInTitle (search results only)
├─ fetchPage.ts      # fetch + Readability + Jina + snippet fallback, links, dates
├─ verify.ts         # norm, verifyQuote, findName, acceptEdge
├─ people.ts         # PeopleIndex (incremental resolution), applyMerge
├─ graph.ts          # findPaths from taps
├─ score.ts          # weights, strengths, scorePath, pickTop
├─ hooks.ts          # gatherHooks (D's recent activity)
├─ cards.ts          # card create/load, rung logic, token check
├─ registry.ts · runner.ts · replay.ts · sse.ts · events.ts · types.ts
├─ prompts/          # profile, spec, people, fit, orbit, leads, hooks, note, why, messages, fallback
├─ steps/            # 1-profile … 8-fallback, index.ts (PHASE1 / PHASE2)
└─ client/           # sse.ts, api.ts, receipt.ts (text-fragment links)
components/          # GoalInput, VoiceButton, TargetTabs, OrbitView, OrbitChip, KnowPopover,
                     # ResearchFeed, HonestyCounter, PathItem, SourceChip, MessagePanel,
                     # TalkingPoints, CardPanel, Ladder, VouchRecorder, AudioPlayer, FallbackPlan
scripts/             # llm-smoke.ts, search-smoke.ts, run-cli.ts
spike/               # throwaway recognition-yield script (#2); not imported by the app
eval/                # goals.json, run.ts, fixtures/, reports/ (gitignored)
data/                # local only (gitignored): bridge.db, audio/
```

### Module ownership

| Module | Owns | Depends on |
|---|---|---|
| `llm.ts` | All model calls, JSON parsing, retries, token logging | OpenRouter, `cache.ts`, `limits.ts` |
| `search.ts` / `fetchPage.ts` / `linkedin.ts` | All reads of the public web | Search API, Jina, `cache.ts` |
| `verify.ts` | Whether a quote and names are really on a page | nothing (pure) |
| `people.ts` / `graph.ts` / `score.ts` | Resolution, paths, scores | pure (`verify.ts` for `norm`) |
| `registry.ts` / `runner.ts` / `replay.ts` | Phases, events, taps, re-attach | `steps/*`, `cache.ts` |
| `steps/*` | One transformation each | the helpers above |
| `cards.ts` + card routes | Path Cards, vouches, audio | `db.ts`, run snapshots |
| `types.ts` / `events.ts` | The contracts | — |

**Contracts rule:** `lib/types.ts` and `lib/events.ts` are written complete in the scaffold issue (#1). Later changes must be additive (new optional fields), and the PR must say so.

**Stub rule:** the runner issue (#6) creates every step as a stub that emits a progress line, so the whole flow runs end to end from day one. Each step issue replaces exactly its own stub file.

## Design decisions log

**D1–D13** were made writing v2. **D14 onwards** (the v3 recognition flow) are in [../DECISIONS.md](../DECISIONS.md). Where a later decision replaces an earlier one, it's marked here.

| # | Decision | Status |
|---|---|---|
| D1 | Ranking uses the tech-tab rules: buttons set closeness, company link = 0.35, no ×0.6 | Current |
| D2 | `GET /api/run/:id/events?after=N` for reconnecting | Current |
| D3 | In-memory run registry + SQLite snapshot per step | Current |
| D4 | Local laptop only, no Vercel | **Replaced by D18** (one hosted instance + local replay copy) |
| D5 | Path kind `"known"` when A already knows D | Current (now: A taps D) |
| D6 | A and Ds match on aliases and handles | Current |
| D7 | No `Edge.side`; `foundVia` for debugging | Current |
| D8 | Mention ids before resolution, stable ids after | **Replaced by D21** (incremental index assigns stable ids immediately) |
| D9 | Page date order: search API → meta → JSON-LD → `<time>` → unknown | Current |
| D10 | Speech recognition `continuous: true`, stop on release | Current |
| D11 | Editing spec chips aborts phase 1 and reruns step 3 | **Cut by D21** |
| D12 | Skip linkedin.com; Jina for social sites; snippet last resort | **Changed by D17** (LinkedIn search results used as snippets, pages never fetched) |
| D13 | `awaiting_confirm` expires after 30 min | **Cut by D15** (no pause; taps stream during research) |
