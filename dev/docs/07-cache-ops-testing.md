# 07 · Cache, hosting, operations, testing

Spec **v3 (recognition flow)**.

## Database (`lib/db.ts`)

One SQLite file at `CACHE_PATH` (default `./data/bridge.db`, or `/data/bridge.db` on the server). `lib/db.ts` opens it once (on `globalThis`, so hot reloads don't open extra connections) and runs every migration on startup. **All tables are created in the LLM-and-cache issue (#3)**, so later issues never edit the schema at the same time.

```sql
PRAGMA journal_mode = WAL;     -- the server writes while scripts read

CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,          -- sha256(kind + canonical JSON of input)
  kind TEXT,                     -- 'search' | 'page' | 'llm'
  value TEXT,
  created_at INTEGER,
  expires_at INTEGER             -- NULL = forever; set for cached failures (1 h)
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  run_key TEXT,
  source_run_id TEXT,            -- set when this run is a replay
  profile TEXT, goal TEXT,
  status TEXT,
  snapshot TEXT,                 -- RunSnapshot JSON, written after every step and tap
  created_at INTEGER,
  updated_at INTEGER,
  pinned_label TEXT
);
CREATE INDEX IF NOT EXISTS runs_key ON runs(run_key, status, created_at);

CREATE TABLE IF NOT EXISTS run_events (
  run_id TEXT, seq INTEGER, phase INTEGER, t INTEGER, event TEXT,
  PRIMARY KEY (run_id, seq)
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,           -- 10 random url-safe chars
  run_id TEXT, path_id TEXT,
  bridge_token TEXT,             -- 32 hex chars; gates the bridge view and the vouch
  rung TEXT,                     -- found | confirmed | vouched | accepted
  payload TEXT,                  -- frozen PublicCard fields (path, people, messages, a)
  created_at INTEGER, accepted_at INTEGER
);
CREATE INDEX IF NOT EXISTS cards_run ON cards(run_id, path_id);

CREATE TABLE IF NOT EXISTS vouches (
  card_id TEXT PRIMARY KEY,
  level TEXT,                    -- intro | mention | advice | not_now
  audio_path TEXT, mime TEXT,    -- under ${DATA_DIR}/audio/
  created_at INTEGER
);

-- D40, additive: who each user told StanLead they know (05 § Network memory)
CREATE TABLE IF NOT EXISTS known_people (
  owner_key TEXT,                -- sms:+1555… | web:host/path | name:first last
  person_key TEXT,               -- normName, plus "@" + normOrg when the org is known
  name TEXT, org TEXT,
  closeness INTEGER,             -- 1 | 2 | 3
  note TEXT,                     -- the voice note, if any
  source TEXT,                   -- tap | text | import | save | scout
  first_seen INTEGER, last_seen INTEGER,
  PRIMARY KEY (owner_key, person_key)
);
CREATE INDEX IF NOT EXISTS known_people_seen ON known_people(owner_key, last_seen);

-- D51, additive: the personal CRM. Added by ALTER TABLE after a PRAGMA table_info check
-- (migrate() in lib/db.ts), so a database already on the volume migrates in place.
ALTER TABLE known_people ADD COLUMN headline TEXT;
ALTER TABLE known_people ADD COLUMN urls TEXT;          -- JSON array
ALTER TABLE known_people ADD COLUMN handles TEXT;       -- JSON array
ALTER TABLE known_people ADD COLUMN tags TEXT;          -- JSON array, the user's labels
ALTER TABLE known_people ADD COLUMN want_to_meet INTEGER;
ALTER TABLE known_people ADD COLUMN last_contact INTEGER;
-- closeness may now be NULL: a saved target she doesn't know (never read by runs)

CREATE TABLE IF NOT EXISTS crm_evidence (     -- every fact keeps its receipt
  owner_key TEXT, person_key TEXT, url TEXT, quote TEXT,
  via TEXT,                      -- save | scout | run
  at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS crm_evidence_key ON crm_evidence(owner_key, person_key, url, quote);

CREATE TABLE IF NOT EXISTS crm_nudges (
  owner_key TEXT, person_key TEXT,
  kind TEXT,                     -- job_change | new_post
  text TEXT, url TEXT, at INTEGER,
  PRIMARY KEY (owner_key, person_key, url)
);
```

(`conversations` and `inbound_messages` for Text StanLead are listed in `lib/db.ts`, and so are her LinkedIn graph's `li_people`, `li_links` and `li_jobs` (D56, owner-scoped; docs/08 § 5c).)

### Keys

- **Network cache keys:** search = provider + query + n (+ objective for Exa); page = canonical URL; llm = model + system + full prompt + temperature. Search keys stay per provider on purpose: providers return different results and each result records its `provider`. So that a run warmed on the primary isn't cold while the breaker sends traffic to the fallback, `search()` checks the **primary's** cache entry first, whatever the breaker state (see § Hosting, Search breaker).
- **Run key:** sha256 of the lowercased profile name, the sorted canonical links, and the whitespace-normalised, lowercased goal. The `about` line isn't part of the key.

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

## Replay (`lib/replay.ts`)

- `POST /api/run` with `mode: "auto"` finds the newest completed run with the same `run_key`, preferring a pinned one. `mode: "live"` (or `/?live=1`) always runs live.
- A replay creates a **new run id** with `source_run_id` pointing at the original. The source run is never changed.
- **Phase 1** events are re-emitted with a delay of **min((tᵢ − tᵢ₋₁) × `REPLAY_SPEED`, 1500 ms)** (`REPLAY_SPEED = 0.35`), so a 60-second research phase replays in about 20 seconds and still visibly streams. `debug` events are skipped. At the end, the snapshot is cloned to the new id (with taps cleared).
- **Taps are live:** the presenter taps chips during the replay, and they're stored on the new run as normal.
- **Phase 2:** if the new run's taps equal the source run's taps at its last phase 2 (same set of `{personId, closeness}`), phase 2 replays with compressed timing. Otherwise it runs live, which is fast because pages, searches and hooks, and most LLM calls, are already cached. Voice-note wording doesn't affect matching.
- **Cards:** `POST /api/cards` and the lookup check the run **and its source run** (D25), so a replay shows the real card with the real vouch.
- `run.started` carries `replay: true`. Nothing on screen says so; the debug overlay (P1) shows it.

```ts
async function replayPhase(h: RunHandle, source: string, phase: 1 | 2) {
  const evs = db.events(source, phase).filter(e => e.type !== "debug" && e.type !== "run.started");
  h.emit({ type: "run.started", runId: h.snap.id, replay: true, phase });
  let prevT = evs[0]?.t ?? 0;
  for (const e of evs) {
    if (h.research.signal.aborted && phase === 1) return;    // Find my path pressed mid-replay
    await sleep(Math.min((e.t - prevT) * env.REPLAY_SPEED, 1500));
    prevT = e.t;
    const { seq, t, ...rest } = e;
    h.emit(rewriteRunId(rest, h.snap.id));
  }
}
```

If Find my path is pressed mid-replay, stop re-emitting phase 1 and copy the source snapshot's research state, so every person found in the original is available for ranking.

### Pinning demo runs

- `POST /api/run/:id/pin { label }` on a completed run sets `pinned_label`. In production it needs the team: header `x-bridge-team: $TEAM_SECRET` (or an IP in `RATE_LIMIT_ALLOW_IPS`), else 403, so nobody on the public URL can re-point a demo label. `pnpm cli --pin` writes the database directly and needs neither.
- `/?demo=<label>` loads the pinned run's profile and goal into the input screen, ready to speak or submit.
- **Back up the database** after the final demo prep: `sqlite3 bridge.db ".backup bridge-backup.db"` (not `cp`, because of WAL mode). Keep a copy on the demo laptop (for the local fallback), a USB stick and a cloud drive. Back up `audio/` too.

## Hosting

**One always-on instance with a persistent volume** (D18). Railway is the default; Fly.io works the same way. The runbook (every env var and what breaks without it, the Railway shell, rollback, the 4:30 plan) is [DEPLOY.md](DEPLOY.md).

| Setting | Value |
|---|---|
| Source | GitHub repo, branch `main`, deploy on push |
| Build / start | `Dockerfile` (multi-stage: `pnpm install --frozen-lockfile && pnpm build`, then a slim run stage) / its `CMD`: `as-app next start -p $PORT` (fixes `/data` ownership, drops to the `node` user). `railway.json` has no `startCommand` so the `CMD` runs |
| Node | 22 in the image (better-sqlite3 13 needs 22; package.json `engines` says `>=20`) |
| Volume | one volume mounted at `/data`; `DATA_DIR` must be that path (the image defaults to `DATA_DIR=/data`, `CACHE_PATH=/data/bridge.db`) |
| Env | everything in `.env.example`, plus `PUBLIC_BASE_URL=https://<app>.up.railway.app` (table in [DEPLOY.md](DEPLOY.md#environment-variables)) |
| Health check | `GET /api/health` → `{ ok, db, version, uptime }`, 503 when the database won't open; `railway.json` `healthcheckPath`, timeout 120 s; restart policy `ALWAYS` |
| Instances | **exactly 1** (the registry and SQLite are per process) |
| After deploy | `pnpm smoke https://<app>.up.railway.app` (health, `/`, 5 s of the mock stream; exit 1 on failure) |

- **HTTPS matters:** phones only allow microphone access on secure origins, so the vouch recorder works on the hosted URL. In local dev, `localhost` is fine. For testing on a phone against a laptop, use `cloudflared tunnel --url http://localhost:3000`.
- `PUBLIC_BASE_URL` builds the bridge and target links in `POST /api/cards`. It must be the hosted URL, even when a card is created from a local run.
- **Search breaker (#81):** after 2 consecutive failed primary searches (402/429/5xx or a timeout, each after its 2 retries) the breaker opens and searches go to `SEARCH_FALLBACK` for 60 s (`BREAKER_TRIP`, `BREAKER_COOLDOWN_MS` in `lib/search.ts`). Then it's half-open: the next search probes the primary once (no retries; other searches keep using the fallback meanwhile). A success closes it, a failure opens it for another 60 s. Each change is a `debug` search event (`breaker:open:exa->tavily`, `breaker:half-open:exa`, `breaker:closed:exa`) and a server log line; a call that fell back still logs `fallback:<primary>-><fallback>` (what `pnpm run doctor` looks for). A primary cache hit always answers first, so a warmed run stays warm while the breaker is open. Per process; a restart closes it.
- **Local fallback:** the demo laptop runs `pnpm build && pnpm start` with a fresh copy of the hosted `bridge.db`. It can replay pinned runs offline, but voice input, live runs and other people's phones need the internet.

### Security on the public URL

The hosted app is open to anyone with the link. What guards it (security review, Dec 6):

- **SSRF:** every page StanLead reads (the user's links, search results, links found on pages) goes through `publicUrlBlockReason` in `lib/http.ts` before each request and again on every redirect hop (`lib/fetchPage.ts` follows redirects by hand). Refused: non-http(s) schemes, credentials in the URL, `localhost`, single-label hosts, `*.internal` / `.local` / `.localhost`, and any host that is or resolves to a loopback, private, link-local, CGNAT, multicast, reserved or metadata address (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, 0/8, ::1, fc00::/7, fe80::/10, IPv4-mapped forms). A refused page is just "no page". Known gap: DNS rebinding between the check and the fetch (#120).
- **Rate limits:** an in-memory token bucket per client IP (Railway's `X-Real-IP`, else the last `X-Forwarded-For` hop) and route group. `RATE_LIMIT_PER_MIN` (default 10) is the budget for `POST /api/run` and `/paths`; `/messages`, `/know-name`, `/mutuals` get 2×, card create / vouch / accept and `/api/sms/sim` 3×, taps and connections 12×. Over it: 429 "Too many requests from your network. Wait a minute and try again." with `Retry-After: 60`. `SSE_MAX_PER_IP` (default 20) caps open streams per IP. `0` turns either off. Bodies over a route's cap are a 413 (64 KB JSON, 2 MB + framing for a vouch, 6 MB mutuals, 8 MB connections, 256 KB webhook).
- **The demo team:** a venue's Wi-Fi puts the whole room behind one IP. Put the team's IP in `RATE_LIMIT_ALLOW_IPS` (comma-separated) or, for scripts and curl, send `x-bridge-team: $TEAM_SECRET`; both skip the limits and the stream cap. Allowlisting a shared venue IP lifts the limit for everyone on it: prefer a phone hotspot for the demo laptop and allowlist that.
- **Cards:** the bridge token `k` is 128 random bits, compared in constant time; card ids are 60 random bits. Vouch audio is checked against the 4 MIME types and 2 MB, saved as `audio/<card id>.<ext>` (never a name from the request), and served with its stored type and `nosniff`. The card page sends no `Referer`, so `?k=` never leaks to the links on it.
- **Headers** (`next.config.ts`): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on `/c/*`), `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'`, `Permissions-Policy: microphone=(self)`, no `X-Powered-By`.
- **Webhook:** `/api/sms/inbound` is a 404 unless `MESSAGING=bluebubbles`, compares `?secret=` in constant time (403), caps the body at 256 KB (413), answers bad JSON with 400 and dedupes on the message guid. The secret sits in the URL, so rotate it after the event.
- **`ALLOW_MOCK`:** neither `railway.json` nor the `Dockerfile` sets it; it comes from the Railway variables. With it unset (or 0) `/api/mock-*`, the `demo` card, `/dev/*` and `/api/sms/sim` are 404. Setting it to 1 for the `/?mock=1` fallback is a fair trade on demo day: the mock routes only stream the recorded fixtures (`speed` ≤ 10) and the demo card is read-only, but with `MESSAGING=sim` it also opens `/dev/phone` and `/api/sms/sim`, which start real (rate-limited) runs on our keys. Prefer `ALLOW_MOCK=0` and replaying a pinned run; turn it on only if live search is down.
- **Still open:** the run id is the only owner credential, and it is in the page URL (`?run=`): don't show the address bar on the projector (#118). Web memory is keyed by a claimed link or name, so set `MEMORY=0` on the public host unless the demo needs a remembered glow (#119).

### Real iMessage (BlueBubbles, #59)

Text StanLead texts go out as blue bubbles from a BlueBubbles server on the team Mac. Full checklist: `dev/demo/imessage-setup.md`.

1. Install BlueBubbles Server from the GitHub releases (`BlueBubblesApp/bluebubbles-server`; the Homebrew cask is disabled). Right-click → Open the first time.
2. Sign Messages into the dedicated StanLead Apple ID (not a personal one). Grant Full Disk Access, Accessibility and Automation (Messages). Sending uses AppleScript: no SIP changes, no Private API.
3. In BlueBubbles: set a server password and turn on the Cloudflare (or ngrok) proxy for a public URL. Add a webhook for **new messages** → `https://<app>.up.railway.app/api/sms/inbound?secret=<SMS_WEBHOOK_SECRET>`.
4. On Railway: `MESSAGING=bluebubbles`, `BLUEBUBBLES_URL=<the proxy URL>`, `BLUEBUBBLES_PASSWORD`, `SMS_WEBHOOK_SECRET`; redeploy.
5. Keep the Mac awake through judging: power plugged in, auto-updates off, and `caffeinate -dimsu` in a Terminal left open. The Cloudflare URL changes when BlueBubbles restarts: update `BLUEBUBBLES_URL` if it does.

`MESSAGING=sim` switches back to the `/dev/phone` fake phone with no code change. Keep volume demo-sized: Apple may flag a new Apple ID that sends a lot quickly.

### Real SMS (Pingram, D64)

Text StanLead over plain SMS from any phone, no Mac needed. The sender's number is their identity: no login, and a number linked to a web identity (D57 alias) sees the same network.

1. In app.pingram.io → Environments, copy the API key. The account here is in the Canada region.
2. Webhooks → **Add endpoint** → URL `https://<app>.up.railway.app/api/sms/pingram` (the deployed `PUBLIC_BASE_URL` + `/api/sms/pingram`; must be public HTTPS, so not localhost). Events: **SMS_INBOUND**, **SMS_UNSUBSCRIBE**, **SMS_SUBSCRIBE**. Save, then copy the endpoint's signing secret (`pingram_whsecret_…`).
3. On Railway (or `.env.local`): `MESSAGING=pingram`, `PINGRAM_API_KEY`, `PINGRAM_BASE_URL=https://api.ca.pingram.io`, `PINGRAM_WEBHOOK_SECRET=<the signing secret>`, optionally `PINGRAM_SMS_TYPE` (default `stanlead_reply`); redeploy. `pnpm doctor` checks they are set.
4. One real text: `corepack pnpm tsx scripts/pingram-smoke.ts --to <your number>`. Reply to it with a goal: StanLead answers.
5. On Pingram's free shared number, inbound only works from a phone that has already received a text from it (step 4 does that). A dedicated number works for anyone.

STOP / START / HELP are handled in `lib/messaging/pingram.ts` (opt-outs in `sms_optouts`); StanLead never texts an opted-out number. If the 10DLC campaign also has auto-replies set in Pingram, a STOP that Pingram reports first is not confirmed twice. Webhook security: signature + timestamp checked (401), 256 KB cap, deduped on `X-Pingram-Id`.

## Concurrency, timeouts and errors

A slow page or a failed call never stops a run. Steps write as they go and stop at their timeout.

### Limits (shared `p-limit` pools, `lib/limits.ts`)

| Resource | Concurrency | Timeout | Retries |
|---|---|---|---|
| Search API | 5 | 6 s | 2 (on 429 or 5xx; backoff 0.5 s, then 1.5 s) |
| Page fetch | 6 | direct 5 s to headers, 8 s total, 2 MB cap; Jina from 3 s in parallel; 10 s per page, then the snippet (D37) | none (first good body of direct or Jina wins) |
| Fast-model LLM call | 8 | 20 s | 2 |
| Strong-model LLM call | 3 | 40 s | 2 |

A page read's worst case is **10 s** (before D37 it was 18 s: an 8 s direct timeout, then Jina serially for up to 10 s). Pool wait in `pools.page` comes on top of that.

**Several runs at once (measured Dec 6, fake network).** The pools are process-wide, so two judges texting StanLead while the web demo runs share them. `lib/concurrency.test.ts` runs three at once on renamed copies of the fake world and checks each ends exactly as it does alone (people, edges, events, stats, memory rows, `people.merged`, SSE stream), and that one stopped by Find my path leaves the others alone. With fake timings of search 1.2 s, page 0.9 s, fast call 2.5 s and strong call 7 s (the strong figure is on the slow side), one run alone takes 34.8 s to `research.done` and 56.4 s to `run.completed`. One run alone already fills the strong pool (3 of 3) and the search pool (5 of 5).

| Pools (search / page / fast / strong) | Runs | Latest research.done / run.completed | Added vs alone | Tightest step |
|---|---|---|---|---|
| 5 / 6 / 8 / **3** (default) | 3 | 44.2 s / 77.3 s | +9.4 s / +20.9 s | messages 21.1 of 30 s, targets 18.6 of 24 s; none partial |
| 5 / 6 / 8 / **3** (default) | 5 | 55.5 s / 88.2 s | +20.7 s / +31.9 s | runs 4–5: spec falls back to the fast model (11 s), targets and rank partial, run 5 writes no messages |
| 5 / 6 / 8 / 6 | 3 | 40.9 s / 67.1 s | +6.1 s / +10.7 s | messages 14.2 of 30 s |
| 5 / 6 / 8 / 6 | 5 | 50.6 s / 77.7 s | +15.8 s / +21.3 s | targets 18.6 of 24 s; none partial |
| 8 / 6 / 8 / 6 | 3 | 37.6 s / 64.1 s | +2.9 s / +7.8 s | messages 14.5 of 30 s |

**Demo day:** the defaults hold for the stage case (three runs, every step inside its budget). If more than three runs may overlap, set `llmStrong` to 6 in `lib/limits.ts`: it halves the third run's added time and keeps five runs whole, for the same number of calls (no extra cost). Raise `search` only if the search plan allows more than 5 requests at once. The page pool never filled (5 of 6 at most); the fast pool reached 8 of 8 with three runs, and the steps that only use it (profile, notes) took no longer. `llm()` starts its 20 s / 40 s call timer before the pool wait, so a call queued that long would time out before it is sent; that needs far more than five runs.

### Step timeouts

| Step | Timeout | When it runs out |
|---|---|---|
| 1 Profile | 8 s | Continue with name, about line and goal |
| 2 Spec | 12 s | Retry with the fast model, then a template spec |
| 3 Targets | 20 s | Score whoever has been extracted |
| 4 Orbit | 40 s | Keep everyone found so far (D1's wave and A-side run first) |
| 5 Notes | 8 s | Unparsed notes count as closeness from the tap only |
| 6 Rank | 12 s | Template "why" sentences |
| 7 Messages | 30 s (25 s per path, in parallel) | Show messages as each path finishes |
| 8 Fallback | 20 s | "Try another target" |

The runner enforces the budget even for a step that ignores its signal: 5 s after the timeout (`STEP_GRACE_MS`, above the orbit's 3 s drain) it moves on without the step, reports `step.completed` with `partial: true` after a "Took too long" `step.progress`, and swallows the step's late rejection. Step 2's strong call stops 8.5 s in so the fast retry has time to answer before the 12 s budget.

**Streams:** SSE sends `: open` at once and `: ping` every 10 s, so a proxy never sees a quiet connection during the orbit's tail; the client gives up after 35 s of silence and re-attaches.

### Page caps

`MAX_PAGES_PER_TARGET=10` (first wave + leads), `MAX_PAGES_ASIDE=8`, `TARGETS=3`, so at most 38 pages for the orbit, plus 12 for targets and 9 for hooks.

### Errors

| Failure | Handling |
|---|---|
| One page or LLM call fails | Skip the item, log it, keep going |
| A whole step throws | `error` with `recoverable: true`; the next step uses whatever is in the snapshot |
| A step hangs past its timeout | Left behind 5 s later; `step.completed` `partial`, the run goes on |
| Anything escapes a phase (outside a step) | One `error` with `recoverable: false`, so the stream always ends; a failed snapshot or event write is logged, never thrown |
| One path's messages throw | `error` for that path only; the others still arrive before `run.completed` |
| Invalid OpenRouter key or no credits left | `error` with `recoverable: false`; "Model access failed" + "Use cached demo" |
| The same, in phase 2 after `path.ranked` (or `fallback.ready`) in that phase (#79) | The run keeps its paths: a `step.progress` and an `error` with `recoverable: true` ("Messages unavailable: model access failed (…). Your paths are kept."), `step.completed` `partial`, the remaining phase 2 steps are skipped, then `run.completed`. The snapshot is `completed` with `partial: { step, message }`. Recoverable because the client turns a non-recoverable error into the error screen. Before anything is ranked it's the row above |
| Search provider out of credits or rate-limited | The search breaker moves searches to `SEARCH_FALLBACK` for 60 s, then probes the primary again (§ Hosting) |
| Page behind a login wall | Jina Reader, then the search snippet |
| Client disconnects mid-stream | The run keeps going; the client re-attaches with `GET /api/run/:id/events?after=N` |
| Server restarts mid-run | A phase in progress is lost (start again; it's mostly cached). Taps, re-ranks and cards still work from the stored snapshot |
| Vouch upload fails on a phone | The recorder keeps the blob and offers Retry; the level alone can be sent without audio |

### Cost

About **280k tokens** per live run (~60 fast calls × 4k + ~6 strong × 6k). Replays and repeat runs of a cached goal cost almost nothing. Check the balance with `/credits` before running the eval or the spike on many goals.

## Configuration

`.env.local` at the repo root (never committed). `lib/env.ts` validates with zod **lazily** (on first use), so the mock routes and the UI work without any keys. The full list with defaults is `.env.example`; the hosted values and what breaks without each are in [DEPLOY.md](DEPLOY.md#environment-variables).

```bash
OPENROUTER_API_KEY=...          # from /credits in the team Discord channel
MODEL_FAST=...
MODEL_STRONG=...
MODEL_VISION=...                # P1: the mutuals screenshot booster (#30) only
SEARCH_PROVIDER=exa             # exa | tavily | brave
SEARCH_API_KEY=...
SEARCH_FALLBACK=tavily
SEARCH_FALLBACK_KEY=...
JINA_API_KEY=                   # optional
PUBLIC_BASE_URL=http://localhost:3000   # hosted: https://<app>.up.railway.app
DATA_DIR=./data                 # hosted: /data
CACHE_PATH=./data/bridge.db     # hosted: /data/bridge.db
REPLAY_SPEED=0.35
TARGETS=3
MAX_PAGES_PER_TARGET=10
MAX_PAGES_ASIDE=8
BLOCK_DOMAINS=pinterest.com,quora.com
SNIPPET_ONLY_DOMAINS=linkedin.com
JINA_DOMAINS=x.com,twitter.com,instagram.com,tiktok.com,youtube.com
ALLOW_MOCK=1                    # serves /api/mock-run and the "demo" card; 0 in production (§ Security on the public URL)
RATE_LIMIT_PER_MIN=10           # runs per minute per IP; other routes scale from it; 0 = off
SSE_MAX_PER_IP=20               # open SSE streams per IP; 0 = off
RATE_LIMIT_ALLOW_IPS=           # the demo team's IPs, comma-separated: no limits
TEAM_SECRET=                    # x-bridge-team header: no limits, and pinning in production
MEMORY=1                        # D40: remember who each user taps (per owner, max 500); 0 = off (reads and writes)
LOG_LEVEL=info
```

To forget one user: `forget(ownerKey)` in `lib/memory.ts` (e.g. `pnpm exec tsx -e 'import("./lib/memory").then(m => console.log(m.forget("sms:+15551234567")))'`), or `DELETE FROM known_people WHERE owner_key = ?`.

### Packages

```
next react react-dom typescript tailwindcss
zod openai better-sqlite3 p-limit
@mozilla/readability jsdom
vitest tsx            # dev
```

Prefer no new dependency. If one is needed, say why in the PR.

## Testing and evaluation

Testing answers two questions: **do the links it shows actually exist**, and **does the user recognise someone near the target often enough**?

### The spike (#2, Saturday): recognition yield

A throwaway script in `spike/`, separate from the app, answers the riskiest question before the UI is built: when we show a teammate the people around the targets for their own goal, do they recognise anyone?

- 10 real goals across 2–3 teammates: creator brand deal, podcast guest spot, internship or job at a named company, meeting an investor or founder, a research mentor.
- For each goal it prints the 3 targets and their orbit, and the teammate marks who they know.
- Outputs `spike/results/<slug>.json` and a summary in DEVLOG.md.
- **Go / no-go at 1 PM Saturday:**
  - ≥ 5 of 10 goals with at least one recognised person → recognition is the core, as planned.
  - 3–4 of 10 → the mutuals screenshot booster (#30) becomes P0.
  - ≤ 2 of 10 → both boosters (#30, #31) become P0, and the team reviews the flow.

### Files

```
eval/
  goals.json              # [{ id, profile, goal, knows: ["Jordan Park"], expect: {...} }]  (knows from the spike)
  fixtures/pages/*.txt    # 10 hand-picked pages for extractor tests
  fixtures/edges.json     # hand-labelled true links for those pages
  fixtures/demo-phase1.jsonl, demo-phase2.jsonl, demo-card.json   # mock streams (04-api-and-events.md)
  run.ts                  # pnpm eval
  spotcheck.md            # human spot-check results
  reports/                # one JSON report per eval run (gitignored)
```

### Checks (`pnpm eval`, #25)

`pnpm eval` runs **offline** by default: the hand-written world in `eval/fixtures/research/world.ts` on the fake network and an in-memory database. It costs nothing, and everything it prints is labelled **synthetic**. `pnpm eval --live [--goal <id>]` runs the goals in `eval/goals.json` (copy `eval/goals.example.json`) for real, in-process like `pnpm cli`, so the checks can read the cached pages; it refuses, running nothing, without `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG` and `SEARCH_API_KEY` (D28). Each goal auto-taps orbit people whose names match `knows` (closeness 2, no note), runs Find my path and checks the snapshot. `--corrupt` (offline only) overwrites one cached page after the run, so the hallucination check must fail with exit code 1.

- **Model audit:** the raw model replies are checked too (quotes not on their page, links the prompt never gave). These are bad outputs the pipeline's guards caught; the output checks below prove none got through.
- **Path Cards:** every card the run could make has `people` = `path.nodes`, receipts that are verified edges and talking-point links that are hooks or null, and its target view (no `k`) never contains the token or `toB`.

- **Hallucination check:** re-run `acceptEdge` (or the org-evidence check) on every edge against the cached page. **Target 0 failures; any failure blocks the demo.** Non-zero exit code on failure.
- **Recognition yield:** the share of goals where at least one `knows` name appears in the orbit. Target ≥ the spike's number.
- **Time to first person** (first `person.near`): median ≤ 35 s live. **Phase 1:** median ≤ 75 s. **Phase 2:** median ≤ 30 s.
- **Demo path check:** goal 1 ranks the known path in the top 3 on three runs in a row, with the `llm` cache rows cleared each time (pages kept).
- **Message check:** every proper noun in the messages appears in the inputs (the same check as step 7).
- **Human spot check:** a teammate opens 10 random edges and confirms each source says what the edge claims, in `eval/spotcheck.md`.
- Each run writes `eval/reports/<timestamp>.json`.

### Unit tests (vitest)

- **`verify.ts`:** accepts curly-quote, non-breaking-space and dash variants; accepts a fuzzy match with one dropped word; rejects a quote with one changed name; rejects quotes under 20 characters; rejects names more than 600 characters from the quote; finds a person by handle.
- **`linkedin.ts`:** the three title shapes, no org, a company page → `null`, a single name → `null`.
- **`people.ts`:** "Maya Lee" and "Maya L." at Glow Recipe merge (final pass); two John Smiths at different orgs stay separate; `@kaybeauty` resolves to A's seed; a handle links two people → a merge is reported.
- **`graph.ts`:** taps produce known, direct and company paths; no company path without `orgEvidence`; untapped people never appear in a path; B can be another target.
- **`score.ts`:** the worked example gives 0.86, 0.62 and 0.33; the diversity cap (2 per D, 2 per B); tie-breaking; the hesitation halving.
- **`client/sse.ts`:** frames split across chunks and several frames in one chunk.
- **`client/receipt.ts`:** encoding of `-`, `,` and `&`; a URL with an existing `#`.

## Milestones

Work is tracked in GitHub issues, grouped into four milestones. The tracker issue (pinned) lists every issue.

| Milestone | Due | Done when |
|---|---|---|
| **M1 · Foundations + spike** | Sat 3 PM | Scaffold, LLM/cache, search/fetch, verify, runner with stubs, people index, graph/score, deploy, app shell all merged. Spike go/no-go made (1 PM) |
| **M2 · End-to-end** | Sun 2 AM | A live run goes goal → orbit → taps → paths → messages → Path Card → vouch on a phone, on the hosted URL. Replay works. The real demo card has been sent |
| **M3 · Feature freeze** | Sun 10 AM | Eval passes with 0 hallucinations; demo goal + 2 backups pinned; real users tried it; P1s that made it are merged |
| **M4 · Submit** | Sun 4 PM | Pitch rehearsed 3×, fallback video recorded, final Build in Public post up by 3:30 PM, submitted |

## Demo-day operations

### Before the demo

Three commands, in this order (details and timings in [demo-day-checklist.md](../demo/demo-day-checklist.md)):

- `pnpm run doctor` (2 h before, again 15 min before): about 30 s. A PASS/WARN/FAIL table for Node, env names, the database and its migrations, disk, the pinned runs (`--label` to check others), `ALLOW_MOCK`, `MESSAGING`, `PUBLIC_BASE_URL` (and a WARN when `PORT` is set and a localhost `PUBLIC_BASE_URL` names another port), and one tiny live call each to search, the fast and strong models (model ids and latency), a page fetch and Jina. Exits 1 on any critical FAIL. Prints names, never values.
- `/dev/lab` (ALLOW_MOCK=1 only): a plain backend lab. Start a run (goal, links, name, about, known names, Live), watch the raw events, targets and orbits, tap people, Find my path, flip Your voice / Generic, create a Path Card, read the snapshot; `?mock=1&go=1` plays the recorded fixture, `?run=<id>&go=1` loads a run. Same API calls as the real client.
- `pnpm warm --goal "…" --about "…" [--name …] [--link …]` (right before going on): phase 1 once, live, through the normal runner, so its searches, pages and model answers are cached. Prints the run id and how many cache entries it wrote. Phase 1 alone never completes a run, so the stage run is still live (nothing replays); it's just mostly cache hits. Use exactly the profile and goal you'll type. Search entries are cached per provider; warm with the primary up (`pnpm run doctor` shows Search PASS, not WARN), and those entries still answer if the breaker moves the stage run to the fallback.
- `pnpm eval --no-report` (offline): 0 blocking failures.


- [ ] The hosted app is on the latest `main`; `GET /api/health` is OK.
- [ ] `pnpm eval` passes with 0 hallucination failures.
- [ ] The demo goal and 2 backup goals are pinned; their `?demo=` links are open in browser tabs (hosted).
- [ ] The real Path Card (with the real vouch) opens from the demo run's results.
- [ ] Local fallback: the demo laptop has `pnpm start` running with a fresh copy of `bridge.db` and `audio/`, in another tab.
- [ ] Database and audio backed up to a USB stick and a cloud drive.
- [ ] Chrome: microphone allowed for the hosted URL, zoom 110%, notifications off, bookmarks bar hidden.
- [ ] Phone hotspot connected once and remembered; the hosted app tested on it.
- [ ] OpenRouter balance checked with `/credits`; enough for at least 10 live runs.
- [ ] 60-second fallback recording saved on the desktop.

### During the demo

- Start each demo from its `?demo=` link, so the profile is already filled in and the presenter only speaks the goal.
- For the judge's live run, type the goal if the room is noisy.
- If the live run hasn't shown its first person by 3:20 on the clock, say "here's one we ran earlier" and switch to a backup tab.

## Open questions

1. **The full theme** ("AI × Voice × …"): ask your mentor. If it changes the direction, it changes these docs first.
2. **Which search provider is primary?** Exa returns page text with the results, which lets step 3 skip most fetches. Pick it if it has credits.
3. **Who is the demo A, and what's the demo goal?** Decided in #24, after the spike.
4. **Name:** StanLead or Keystone (or something else) before the first Build in Public post that shows the product.
