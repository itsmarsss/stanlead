# Deploy (Railway)

How the hosted StanLead is built, configured, checked and rolled back. The design is in [07 § Hosting](07-cache-ops-testing.md#hosting) (one instance, one volume, D18); this page is the runbook.

## What Railway runs

| Piece | Value | Where it's set |
|---|---|---|
| Build | `Dockerfile`, two stages: `build` (Node 22 + python3/make/g++ for better-sqlite3, `pnpm install --frozen-lockfile`, `pnpm build`) and `run` (Node 22 slim, no compilers) | `railway.json` → `build.builder: DOCKERFILE` |
| Start | the image's `CMD`: `as-app next start -p $PORT`. `railway.json` sets **no** `startCommand` on purpose: one would replace the `CMD` and skip `as-app` | `Dockerfile` |
| User | Railway starts the container as root with the volume root-owned. `as-app` (in the image) runs `chown -R node:node $DATA_DIR`, then drops to the `node` user. No `RAILWAY_RUN_UID` needed | `Dockerfile` |
| Port | Railway sets `PORT`; the server binds `0.0.0.0:$PORT` (3000 if unset) | `Dockerfile` |
| Health check | `GET /api/health` → `{"ok":true,"db":true,"version":"<commit>","uptime":<s>}`, **503** if the database won't open, so a deploy with a broken volume never goes live. Timeout 120 s. The image's `HEALTHCHECK` hits the same route (for `docker run` and Fly; Railway uses `healthcheckPath`) | `railway.json`, `Dockerfile` |
| Restart | `ALWAYS` (a crash restarts the process; `ON_FAILURE` gave up after 5) | `railway.json` |
| Replicas | **exactly 1**, no sleeping. The run registry and SQLite are per process | `railway.json` |
| Node | 22 in the image. `package.json` says `>=20`, but better-sqlite3 13 needs 22 | `Dockerfile` |
| Version | `RAILWAY_GIT_COMMIT_SHA` (Railway sets it), shown by `/api/health` | Railway |

### The volume

- **One volume mounted at `/data`** (service → Settings → Volumes). The mount path and `DATA_DIR` must be the same directory: the image defaults to `DATA_DIR=/data` and `CACHE_PATH=/data/bridge.db`.
- What's on it: `bridge.db` (+ `-wal`, `-shm`: the cache, runs, pinned demos, cards, conversations, memory) and `audio/` (vouch recordings).
- **If `DATA_DIR` or `CACHE_PATH` points anywhere else, every redeploy starts from an empty database:** no pinned `demo`, no cards, no vouches, a cold cache. Keep `CACHE_PATH` inside `DATA_DIR` (only `DATA_DIR` gets its ownership fixed).
- A volume can't attach to two containers, so each deploy has a few seconds of downtime while the old one stops. Don't deploy during judging.

## Environment variables

Set them in the service's **Variables**. `lib/env.ts` validates lazily: the app boots with none of them, and a missing key fails only the feature that needs it. `pnpm run doctor` (below) checks them. Never prefix one with `NEXT_PUBLIC_`.

| Variable | Required | Hosted value / default | Without it |
|---|---|---|---|
| `OPENROUTER_API_KEY` | **yes** (live runs) | team key | Live runs, the doctor's LLM rows, Text StanLead runs fail; replays and `/?mock=1` still work |
| `MODEL_FAST` | **yes** (live runs) | `anthropic/claude-haiku-5.5` | Extraction calls fail: no live run |
| `MODEL_STRONG` | **yes** (live runs) | `anthropic/claude-sonnet-5.5` | Spec, rank, messages fail: no live run |
| `MODEL_VISION` | optional | `anthropic/claude-haiku-5.5` | Only the mutuals screenshot booster (#30) answers 503 |
| `SEARCH_PROVIDER` | optional | `exa` (default) | Defaults to `exa` |
| `SEARCH_API_KEY` | **yes** (or `EXA_API_KEY` with exa) | provider key | Every search fails: live runs find nobody |
| `EXA_API_KEY` | alternative | Exa key | Used only when `SEARCH_API_KEY` is empty and the provider is exa |
| `SEARCH_FALLBACK` | recommended | `tavily` | No fallback when the primary is out of credits or rate-limited (the #81 breaker has nowhere to go) |
| `SEARCH_FALLBACK_KEY` | recommended | Tavily key | Same as above |
| `JINA_API_KEY` | optional | | Jina Reader runs keyless at a lower rate limit; login-walled pages fall back to snippets sooner |
| `PUBLIC_BASE_URL` | **yes** | `https://<app>.up.railway.app` (the HTTPS deploy URL, no trailing slash) | Card and Text StanLead links fall back to the request origin or `http://localhost:$PORT`; texted links don't open. Must be HTTPS or the vouch mic won't work on phones. The doctor fails when unset and warns on localhost or http |
| `DATA_DIR` | set by the image | `/data` (the volume) | Image default is right; a wrong value loses vouch audio on every redeploy |
| `CACHE_PATH` | set by the image | `/data/bridge.db` | Image default is right; a wrong value loses the database on every redeploy |
| `ALLOW_MOCK` | demo: **1** | `1` today | `0` (the default) turns off `/api/mock-run`, `/?mock=1`, the `demo` card, `/dev/phone`, `/api/sms/sim`, and `pnpm smoke`'s stream check fails. See the trade-off below |
| `MESSAGING` | optional | `sim` (default), `bluebubbles` or `pingram` | `sim`: Text StanLead is the `/dev/phone` fake phone (needs `ALLOW_MOCK=1`), `/api/sms/inbound` is 404 |
| `BLUEBUBBLES_URL` | with `bluebubbles` | the BlueBubbles Cloudflare/ngrok URL | Sends throw "BLUEBUBBLES_URL is not set": no replies. Changes when BlueBubbles restarts |
| `BLUEBUBBLES_PASSWORD` | with `bluebubbles` | the BlueBubbles server password | Sends fail: no replies |
| `SMS_WEBHOOK_SECRET` | with `bluebubbles` | long random string; webhook is `/api/sms/inbound?secret=<it>` | Every inbound webhook is 403: texts to StanLead are never answered |
| `PINGRAM_API_KEY` | with `pingram` | `pingram_sk_…` from app.pingram.io → Environments | Sends throw "PINGRAM_API_KEY is not set": no replies |
| `PINGRAM_BASE_URL` | with `pingram` outside the US | `https://api.ca.pingram.io` (Canada) | Sends go to the US region and fail for a Canada account |
| `PINGRAM_WEBHOOK_SECRET` | with `pingram` | the webhook endpoint's signing secret (`pingram_whsecret_…`); webhook is `/api/sms/pingram` | Every inbound webhook is 403: texts to StanLead are never answered |
| `PINGRAM_SMS_TYPE` | optional | Pingram notification type; default `stanlead_reply` | — |
| `MEMORY` | optional | `1` (default) | `0` turns off "StanLead remembers" (D40), reads and writes |
| `REPLAY_SPEED` | optional | `0.35` | Default is the tuned value |
| `TARGETS`, `MAX_PAGES_PER_TARGET`, `MAX_PAGES_ASIDE` | optional | `3`, `10`, `8` | Defaults are the tuned values |
| `BLOCK_DOMAINS`, `SNIPPET_ONLY_DOMAINS`, `JINA_DOMAINS` | optional | see `.env.example` | Defaults built in; `linkedin.com` stays snippet-only |
| `LLM_REASONING_EFFORT` | optional | `low` (default) | Default is ~3x faster than the model's own default |
| `LOG_LEVEL` | optional | `info` | |
| `PORT`, `RAILWAY_GIT_COMMIT_SHA` | set by Railway | | Don't set them yourself |

An invalid value (e.g. `MESSAGING=imessage`, a `PUBLIC_BASE_URL` that isn't a URL) makes `getEnv()` throw naming the variable, and every route that reads env answers 500; `/api/health` stays up. The doctor's "Env valid" row names it.

### `ALLOW_MOCK` on the demo deploy

Keep `ALLOW_MOCK=1` on the demo deploy. It's the in-place fallback: `/?mock=1` (recorded streams, no keys), the `demo` Path Card, and `/dev/phone` for the sim Text StanLead, all on the same URL the judges already have. The cost: anyone with the URL can open those pages and the mock card. They contain only the fixtures in `eval/fixtures/`, no keys, no real users, and the live app is unchanged. Set it to `0` after judging if the URL stays public.

## Railway shell: doctor, warm, pin

`railway ssh` (or the service's shell in the dashboard) opens a shell in the running container as root, with the service's variables, in `/app`. **Prefix every command with `as-app`**, so files it creates on the volume belong to the app user (a root-owned `bridge.db-wal` makes the server's writes fail until the next restart, which re-fixes ownership).

```sh
as-app pnpm run doctor                         # every row PASS or an understood WARN, exit 0
as-app pnpm run doctor --label demo         # just the pinned demo run

# Pin the demo run (from a live run; a replay can't be pinned). Writes /data/bridge.db.
as-app pnpm cli --goal "[DEMO GOAL]" --link https://stan.store/[HANDLE] \
  --know "[BRIDGE NAME]:3" --live --pin demo

# Warm the cache right before going on stage: exactly the goal and link you'll type.
as-app pnpm warm --goal "[DEMO GOAL]" --link https://stan.store/[HANDLE]
```

These run beside the server against the same WAL database, which is safe. `tsx` is in the image for this (dev dependencies are kept in the run stage).

To take a copy of the hosted database down for the laptop fallback (`sqlite3` isn't in the image; better-sqlite3's online backup is WAL-safe, `cp` isn't):

```sh
as-app node -e "require('better-sqlite3')('/data/bridge.db').backup('/data/bridge-backup.db').then(()=>console.log('ok'))"
railway ssh "base64 -w0 /data/bridge-backup.db" | base64 -d > data/bridge.db   # untested: check with pnpm run doctor locally
```

If that fails, pin the backups on the laptop's own database with the same `pnpm cli … --pin` commands.

## After every deploy

```sh
pnpm smoke https://<app>.up.railway.app
```

Checks `/api/health` (ok, db), `/` (200) and reads `/api/mock-run` for 5 s (needs `ALLOW_MOCK=1`; proves SSE streams through Railway's proxy). Builds nothing, needs no keys, exits 1 on any failure. Then `as-app pnpm run doctor` in the shell for the keys and the pinned runs.

## Roll back

Service → **Deployments** → the last good deployment → **⋮ → Redeploy**. That rebuilds nothing: it reruns that image against the same volume. Migrations in `lib/db.ts` are `CREATE … IF NOT EXISTS` only, so an older build reads a newer database fine. Then `pnpm smoke` against the URL. A bad variable is undone in **Variables** (Railway redeploys on save). Don't delete the volume to "start clean": that deletes the pinned runs, cards and vouches.

## If the deploy is down at 4:30

1. Don't debug on stage. Hotspot first (the venue Wi-Fi may be the problem): reload the hosted tab once.
2. Still down: switch to the laptop tab `localhost:3000/?demo=demo` (the local production build with the copied `bridge.db` and `audio/`, started in the 2-hours-before step).
3. Not started? `pnpm build && pnpm start` takes ~1 min on the laptop; narrate the problem slide meanwhile.
4. Phones need the card link: `cloudflared tunnel --url http://localhost:3000`, then the `https://….trycloudflare.com` URL works for the card and the mic (texted links still say the Railway host).
5. Live runs need the internet and keys in `.env.local`; on a dead network, replay only (`/?demo=demo`), type instead of speaking.
6. Local build broken too: `localhost:3000/?mock=1` (or `pnpm dev`, then `/?mock=1`). Say it's recorded data.
7. Nothing runs: play the 60-second recording and narrate over it.
8. Text StanLead without the deploy: say "the same flow, on the web" and show the replay.
9. After the slot: Deployments → Redeploy the last good build, `pnpm smoke`, then fix forward.
10. Write what broke in DEVLOG.
