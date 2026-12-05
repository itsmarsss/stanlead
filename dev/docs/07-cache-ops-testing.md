# 07 · Cache, operations, testing

## Cache and replay

There are two layers. A **network cache** makes every search, page read and LLM call repeatable and free the second time. A **run log** records every event a run emitted, so the demo can replay a real run at a compressed pace.

### Schema (SQLite, `lib/cache.ts`)

```sql
PRAGMA journal_mode = WAL;     -- the server writes while the eval script reads

CREATE TABLE kv (
  key TEXT PRIMARY KEY,          -- sha256(kind + canonical JSON of input)
  kind TEXT,                     -- 'search' | 'page' | 'llm'
  value TEXT,
  created_at INTEGER,
  expires_at INTEGER             -- NULL = forever; set for cached failures (1 h)
);

CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  run_key TEXT,
  source_run_id TEXT,            -- set when this run is a replay
  profile TEXT, goal TEXT,
  status TEXT,
  snapshot TEXT,                 -- RunSnapshot JSON, written after every step
  created_at INTEGER,
  pinned_label TEXT
);
CREATE INDEX runs_key ON runs(run_key, status, created_at);

CREATE TABLE run_events (
  run_id TEXT, phase INTEGER, seq INTEGER, t INTEGER, event TEXT,
  PRIMARY KEY (run_id, phase, seq)
);

CREATE TABLE confirmations (run_id TEXT PRIMARY KEY, payload TEXT);
```

### Keys

- **Network cache keys:** search = provider + query + n; page = canonical URL; llm = model + system + full prompt + temperature. Use `temperature: 0` for extraction and scoring so cached outputs and fresh outputs agree.
- **Run key:** sha256 of the lowercased profile name, the sorted canonical links and the whitespace-normalised, lowercased goal.

```ts
export const cacheKey = (kind: string, input: unknown) =>
  createHash("sha256").update(kind + "\u0000" + canonicalJson(input)).digest("hex");
// canonicalJson = JSON.stringify with object keys sorted, so key order never changes the hash

export const runKey = (p: Profile, goal: string) =>
  createHash("sha256").update(JSON.stringify([
    p.name.trim().toLowerCase(),
    [...p.links].map(canonicalUrl).sort(),
    goal.trim().replace(/\s+/g, " ").toLowerCase(),
  ])).digest("hex");
```

### Replay

- `POST /api/run` with `mode: "auto"` finds the newest completed run with the same `run_key`. A pinned run is preferred.
- A replay creates a **new run id** (with `source_run_id` pointing at the original). The source run is never changed.
- Phase 1 events are re-emitted with a delay of **min((tᵢ − tᵢ₋₁) × 0.35, 1500 ms)**, so a 60-second research phase replays in about 20 seconds and still visibly streams. `debug` events are not re-emitted.
- **The confirmation cards are real UI:** the presenter taps and records a voice note live.
- **On `POST /confirm`:** if the confirmations match the stored ones (the same set of `{personId, knows, closeness}`), phase 2 replays. If they don't, phase 2 runs live; it's fast because every page, search and hook and most LLM calls are already in the network cache. Voice-note wording is ignored for matching unless it changes the parsed `sharedContext`, in which case only the message calls run live.
- The `run.started` event carries `replay: true`. The UI shows nothing about it on screen, but it's visible in the debug overlay (press `d`) if a judge asks.
- `?live=1` forces a live run even if that goal happens to be cached.

```ts
async function replayPhase(h: RunHandle, sourceRunId: string, phase: 1 | 2) {
  const evs = db.events(sourceRunId, phase).filter(e => e.type !== "debug" && e.type !== "run.started");
  h.emit({ type: "run.started", runId: h.snap.id, replay: true, phase });
  let prevT = evs[0]?.t ?? 0;
  for (const e of evs) {
    if (h.abort.signal.aborted) return;
    await sleep(Math.min((e.t - prevT) * env.REPLAY_SPEED, 1500));
    prevT = e.t;
    const { seq, t, ...rest } = e;
    h.emit(rest);
  }
  h.snap = cloneSnapshot(sourceRunId, h.snap.id, phase);   // so phase 2 / messages work on the new id
}
```

### Pinning demo runs

- `POST /api/run/:id/pin { label }` on a completed run sets `pinned_label`.
- `/?demo=<label>` loads the pinned run's profile and goal into the input screen, ready to speak or submit.
- **Back up `data/bridge.db` to two places** after the final demo prep (a USB stick and a cloud drive). Losing the cache file means losing the prepared runs. Copy it with `sqlite3 data/bridge.db ".backup bridge-backup.db"`, not `cp`, because of WAL mode.

---

## Concurrency, budgets and errors

Every step has a time budget. When the budget runs out, the step moves on with whatever it has finished rather than failing. **A slow page or a failed call never stops a run.**

### Limits (shared `p-limit` pools in `lib/limits.ts`)

| Resource | Concurrency | Timeout | Retries |
|---|---|---|---|
| Search API | 5 | 6 s | 2 (on 429 or 5xx; backoff 0.5 s, then 1.5 s) |
| Page fetch | 6 | 8 s, 2 MB cap | 1 (then Jina, then snippet) |
| Fast-model LLM call | 8 | 20 s | 2 |
| Strong-model LLM call | 3 | 40 s | 2 |

### Step budgets (time on the clock)

| Step | Budget | When the budget runs out |
|---|---|---|
| 1 Profile | 8 s | Continue with name and bio only |
| 2 Spec | 12 s | Retry once with the fast model, then a template spec |
| 3 Candidates | 25 s | Score whoever has been extracted so far |
| 4 Circles | 40 s | Use the edges found so far; the A circle takes priority over D circles |
| 5 Paths | 5 s | Skip the LLM merge pass; merge exact name matches only |
| 6 Confirm | — (waits for the user, 30 min) | Run becomes `expired`; still resumable |
| 7 Rank | 15 s | Use a template sentence for "why" |
| 8 Messages | 25 s per path, run in parallel | Show messages as each path finishes |

**Phase 1 target: about 80 seconds live, about 25 seconds replayed.**

### Errors

| Failure | Handling |
|---|---|
| One page or LLM call fails | Skip the item, log it, keep going |
| A whole step throws | `error` event with `recoverable: true`; the runner passes whatever is in the snapshot to the next step |
| Invalid OpenRouter key or no credits left | `error` with `recoverable: false`; the UI shows "Model access failed" and offers the cached demo |
| Search provider out of credits | Switch to the second provider automatically (`SEARCH_FALLBACK`) |
| Page behind a login wall | Jina Reader, then the search snippet |
| Client disconnects during the stream | The run keeps going on the server; the client re-attaches with `GET /api/run/:id/events?after=N` |
| Server restarts mid-run | Phase 1 in progress is lost (start again; it's mostly cached). A run in `awaiting_confirm` can still be confirmed from its snapshot |

### Cost

Rough cost per live run: about 70 fast-model calls averaging 4,000 tokens, plus about 10 strong-model calls averaging 6,000 tokens, which is roughly **340,000 tokens**. Check how this compares with the team's credit balance using `/credits` before running bulk evaluations. Replays and repeated runs of the same goal cost close to nothing.

---

## Configuration

Everything is configured through `.env.local`, which is never committed: **the OpenRouter key must stay private to the team.** `lib/env.ts` validates it with zod at startup and fails loudly if a key is missing.

```bash
OPENROUTER_API_KEY=...          # from /credits in the team Discord channel
MODEL_FAST=...                  # chosen Saturday night from OpenRouter's list
MODEL_STRONG=...
SEARCH_PROVIDER=exa|tavily|brave
SEARCH_API_KEY=...
SEARCH_FALLBACK=...             # second provider name
SEARCH_FALLBACK_KEY=...
JINA_API_KEY=                   # optional; raises Jina rate limits
CACHE_PATH=./data/bridge.db
REPLAY_SPEED=0.35
MAX_PAGES_A=15
MAX_PAGES_PER_D=6
TOP_DS=5
ENABLE_TWO_HOP=0
CONFIRM_TTL_MIN=30
BLOCK_DOMAINS=linkedin.com,pinterest.com,quora.com
JINA_DOMAINS=x.com,twitter.com,instagram.com,tiktok.com,youtube.com
LOG_LEVEL=info
```

### Packages

```
next react react-dom typescript tailwindcss
zod openai better-sqlite3 p-limit
@mozilla/readability jsdom
vitest tsx            # dev
```

---

## Testing and evaluation

Testing is about one question: **do the paths it shows actually exist?** A small evaluation harness answers that in minutes and runs every time a prompt changes.

### Files

```
eval/
  goals.json              # [{ id, profile, goal, confirm: {name: closeness}, expect: {...} }]
  fixtures/pages/*.txt    # 10 hand-picked pages for extractor tests
  fixtures/edges.json     # hand-labelled true edges for those pages
  fixtures/demo-trace.jsonl  # event stream for frontend development (see 04)
  run.ts                  # npm run eval
  spotcheck.md            # human spot-check results
  reports/                # one JSON report per eval run
```

### Test set (`eval/goals.json`)

| # | A | Goal | Expected |
|---|---|---|---|
| 1 | Demo teammate | The demo goal | The known path in the top 3 |
| 2 | Demo teammate | Creator brand deal (backup goal) | At least 1 sourced path |
| 3 | A teammate | Software job at a named Toronto company | At least 1 direct or company path |
| 4 | A teammate | Meet a named investor or founder | Candidates are real people; no invented edges |
| 5 | A person with almost no public presence | Any goal | The empty state and brain-dump prompt appear |

### Checks (`npm run eval`)

The script runs each goal with `mode: "live"`, auto-confirms the cards named in `confirm` (others skipped), and collects the final snapshot.

- **Hallucination check:** for every edge in every run, load the cached page again and re-run `acceptEdge`. **Target: 0 failures. Any failure blocks the demo until fixed.** Exit code is non-zero on any failure.
- **Extractor precision and recall** on the 10 fixture pages: precision (after verification) must be 1.0; recall target ≥ 0.6.
- **Human spot check:** a teammate opens 10 random edges and confirms each source says what the edge claims. Record the results in `eval/spotcheck.md`.
- **Demo path check:** goal 1 ranks the known path in the top 3 on three runs in a row, with the cache cleared each time except for pages.
- **Timing:** median live phase 1 under 90 s over goals 2–4. The script prints step timings per goal.
- **Message check:** every proper noun in the generated messages appears in the inputs (the same code check as step 8).
- Each run writes `eval/reports/<timestamp>.json`, so a prompt change can be compared with the previous run.

### Unit tests (vitest, pure functions only)

- **`verify.ts`:** accepts curly-quote, non-breaking-space and dash variants; accepts a fuzzy match with one dropped word; rejects a quote with one changed name; rejects quotes under 20 characters; rejects names more than 600 characters from the quote.
- **`resolve.ts`:** "Maya Lee" and "Maya L." at Glow Recipe merge; two people called John Smith at different orgs stay separate; "Mike Chen" and "Michael Chen" at the same org merge; `@kaybeauty` attaches to A.
- **`graph.ts`:** a hand-built graph gives the expected known, direct, company and two-hop paths; no company path without `orgEvidence`; a D is never used as a B.
- **`score.ts`:** the worked example in step 7 gives 0.86, 0.62 and 0.33; the diversity cap (2 per D, 2 per B); tie-breaking.
- **`client/sse.ts`:** the parser handles frames split across chunks and several frames in one chunk.

---

## Build order

Built so the tracks don't block each other. The frontend starts against a recorded event stream before the backend exists.

| Order | Owner | Deliverable | Unblocks |
|---|---|---|---|
| **F0** (hour 0–1) | Prompts/infra | `types.ts`, `events.ts`, `eval/fixtures/demo-trace.jsonl` (hand-written), and `GET /api/mock-run` streaming it with its timings | Frontend can build every screen immediately |
| B1 | Prompts/infra | `env.ts`, `llm.ts`, `cache.ts`, `limits.ts` (task 1) | All steps |
| B2 | Pipeline | `search.ts`, `fetchPage.ts`, `verify.ts` + tests (task 3) | Steps 3–4 |
| B3 | Prompts/infra | Registry, runner, SSE route, replay (task 2) | Real streaming |
| B4 | Pipeline + prompts | Steps 1–3 (tasks 4–5) | First real candidates |
| B5 | Pipeline | Step 4 + extractor fixtures (tasks 6–7) — **the critical one** | Edges |
| B6 | Pipeline | `resolve.ts`, `graph.ts`, `score.ts` + tests, step 5 (tasks 7–8) | Paths |
| B7 | Prompts/infra | Steps 6–8, `/api/messages` (task 10) | Full flow |
| F1–F4 | Frontend | Input + voice → research feed → confirm → results + messages, all against the mock (task 9) | Swap the mock URL for `/api/run` when B3 lands |
| E1 | Anyone | `npm run eval` | Prompt tuning loop |

**Integration checkpoint (Sunday ~2 AM):** the demo goal works end to end live once, and the eval shows 0 hallucinations. If the demo path still isn't found by **4 AM**, switch to the backup goal.

---

## Demo-day operations

The demo runs locally on one laptop with a production build.

### Before the demo

- [ ] `npm run build && npm start` on the demo laptop (a production build avoids slow development-mode compiles).
- [ ] `npm run eval` passes with 0 hallucination failures.
- [ ] The demo goal and 2 backup goals are pinned; the `?demo=` links are open in browser tabs.
- [ ] `data/bridge.db` backed up to a USB stick and a cloud drive.
- [ ] Second laptop: same build, a copy of `bridge.db`, `.env.local`, tested once.
- [ ] Chrome: microphone allowed for localhost, zoom at 110%, notifications off, bookmarks bar hidden.
- [ ] Phone hotspot connected once and remembered; the app tested on it.
- [ ] OpenRouter balance checked with `/credits`; enough for at least 10 live runs.
- [ ] 60-second fallback recording saved on the desktop.

### During the demo

- Start each demo by loading its `?demo=` link, so the profile is already filled in and the presenter only speaks the goal.
- For the live run, type the judge's goal if the room is noisy; voice is shown with the demo goal.
- If a live run goes past **3:35** on the clock, say "here's one we ran earlier" and switch to a backup tab.

---

## Open questions

1. **Which search provider is primary?** Exa returns page text with the results, which lets step 3 skip fetching most pages and saves about 10 s. Pick it if it has credits.
2. **Who is the demo A?** Step 4's recall depends on A's public footprint more than on any prompt. Run step 4 on each teammate tonight and pick the one with the largest A circle.
3. **Two-hop paths** stay off (`ENABLE_TWO_HOP=0`) unless the demo path needs them.
4. **Hooks in replay.** If D posts something new on Sunday, a live phase 2 would still use the cached hooks. That's fine and probably better for the demo; just be aware of it.
