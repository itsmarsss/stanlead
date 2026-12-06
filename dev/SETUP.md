# Setup

## Requirements

- **Node 22+** (better-sqlite3 13; the app needs `AbortSignal.any`, `TextDecoderStream`) and pnpm (`corepack enable` once; the version is pinned in package.json)
- **Chrome** (voice input uses `webkitSpeechRecognition`)
- Build tools for `better-sqlite3` (macOS: `xcode-select --install`)
- `sqlite3` CLI for backing up the database (preinstalled on macOS)
- `gh` CLI, logged in (`gh auth status`), for issues and PRs

## First run

```bash
git clone https://github.com/itsmarsss/hackaistan3.0.git
cd hackaistan3.0
pnpm install
cp dev/env.example .env.local      # then fill in the keys
mkdir -p data/audio
pnpm dev                           # http://localhost:3000
```

No keys yet? Frontend work only needs the mock streams: open **http://localhost:3000/?mock=1**.

## Keys

| Key | Where to get it | Notes |
|---|---|---|
| `OPENROUTER_API_KEY` | `/credits` in the team Discord channel | One shared key. Never commit it or paste it in public channels. Check the balance before the eval or spike |
| `MODEL_FAST`, `MODEL_STRONG` | openrouter.ai/models | Chosen in #3; recorded in DEVLOG.md |
| `MODEL_VISION` | openrouter.ai/models (one that accepts images) | Optional: only the mutuals screenshot booster (#30) uses it |
| `SEARCH_API_KEY` | Exa (exa.ai), Tavily (tavily.com) or Brave (brave.com/search/api) | Whichever has free credits. Exa preferred: it returns page text with results |
| `SEARCH_FALLBACK_KEY` | A second one of the above | Used automatically if the first runs out |
| `JINA_API_KEY` | jina.ai (optional) | Raises rate limits on `r.jina.ai` |

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server |
| `pnpm build && pnpm start` | Production build — **use this for the demo** |
| `pnpm test` | Unit tests |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm cli --goal "…" --about "…" --know "Name"` | A headless run in the terminal |
| `pnpm eval` | Offline eval on the fake world (free, synthetic). `--live` runs `eval/goals.json` (~280k tokens per goal; ask before running) |

## Useful URLs

| URL | What |
|---|---|
| `/` | The app |
| `/?mock=1` | The app against recorded event streams (no keys) |
| `/?demo=<label>` | Pre-fills a pinned demo run's profile and goal; submitting it replays that run (`pnpm exec tsx scripts/record-demo.ts` pins a synthetic `demo` offline; `pnpm cli --goal … --live --know "Name:3" --pin demo` pins a real one) |
| `/?run=<id>` | Reopens a run (also what the page uses after a reload) |
| `/?live=1` | Forces a live run even if the goal is cached |
| `/c/<id>` · `/c/<id>?k=<token>` | A Path Card: target view · bridge view |
| `/c/demo` | The mock card (when `ALLOW_MOCK=1`) |
| `/api/health` | Deploy check |
| `/dev/mic` | Phone mic check: records 3 s and plays it back (when `ALLOW_MOCK=1`) |

## Hosting (Railway)

Details and the reasons are in [docs/07 § Hosting](docs/07-cache-ops-testing.md#hosting). The repo side is done in #9: `Dockerfile`, `railway.json` and `.dockerignore` at the root. **The Railway project itself still has to be created by a person** (the steps below); nobody has deployed it yet, so there's no hosted URL to note here yet.

**What the repo already sets**
- `railway.json`: build with the `Dockerfile` (its `CMD` starts `next start` through `as-app`), health check `GET /api/health`, **1 replica**, no sleeping, restart on failure.
- `Dockerfile`: `node:22-bookworm-slim` (better-sqlite3 13 needs Node ≥ 22, not 20), with `python3 make g++` so `pnpm install --frozen-lockfile` can build better-sqlite3. `next build` runs at image build time and never touches `/data`; `DATA_DIR=/data` and `CACHE_PATH=/data/bridge.db` are set only for the running container.
- `pnpm start` runs `next start -p ${PORT:-3000}`, so it binds Railway's `$PORT`.

**Steps (once, by a person with the team's Railway account)**
1. Railway → **New project** → **Deploy from GitHub repo** → this repo. In the service's **Settings → Source**, set the branch to `main` and keep "deploy on push" on. Railway picks up `railway.json` and builds with the Dockerfile.
2. Service → **Volumes → New volume**, mount path **`/data`**. (Volumes can't be declared in `railway.json`.)
3. Service → **Variables**: everything in `dev/env.example` with real values, plus:
   - `DATA_DIR=/data`
   - `CACHE_PATH=/data/bridge.db`
   - `PUBLIC_BASE_URL=https://<app>.up.railway.app` (fill in after step 4)
   - `ALLOW_MOCK=1` only while testing (`/dev/mic`, `/?mock=1`); set it to `0` for the demo if you don't want the mock routes public.
   Secrets live only here, never in the repo.
4. Service → **Settings → Networking → Generate domain**. Put that URL into `PUBLIC_BASE_URL` and redeploy.
5. **Settings → Deploy:** check there's **1 replica** and no autoscaling, and that **serverless / app sleeping is off** (a sleeping instance breaks Path Cards opened at night). Use a plan that doesn't sleep.
6. Check it:
   - `curl https://<app>.up.railway.app/api/health` → `{"ok":true,"db":true,"version":"<commit sha>"}`
   - Persistence: start a run (`/?mock=1` doesn't create one; use the real app or `curl -N -X POST …/api/run -H 'content-type: application/json' -d '{"profile":{"name":"Test","links":[]},"goal":"get a brand deal"}'`), note the `runId`, redeploy, then `curl …/api/run/<runId>` must still return it.
   - Open `https://<app>.up.railway.app/dev/mic` on an iPhone (Safari) and an Android phone (Chrome): Record 3 seconds → it plays back. Write the supported MIME types into DEVLOG.
7. Post the URL on the Stage 2 ticket (#37) and fill it in here.

**Gotchas**
- A service with a volume doesn't get overlapping (zero-downtime) deploys on Railway, so expect a few seconds of downtime per deploy; check this on the first redeploy. Don't add replicas: the run registry and SQLite are per process.
- iOS Safari records `audio/mp4`, not webm; `/dev/mic` shows what each phone supports.
- Fly.io works the same way: one machine, a volume mounted at `/data`, the same variables.

**Testing the Path Card's mic on a phone against your laptop:** `cloudflared tunnel --url http://localhost:3000` gives you a temporary HTTPS URL. Phones refuse the mic over plain http.

## The database

- Lives at `CACHE_PATH` (`data/bridge.db` locally, `/data/bridge.db` hosted), gitignored. Every search, page and LLM call is cached there, plus every run's events and the Path Cards. Vouch audio is in `DATA_DIR/audio/`.
- **Deleting it loses pinned demo runs and cards.** To start fresh without losing pages, delete only the `llm` rows: `sqlite3 data/bridge.db "DELETE FROM kv WHERE kind='llm'"`.
- Back up with `sqlite3 data/bridge.db ".backup bridge-backup.db"` (not `cp`; WAL mode). Copy `audio/` too.
- To share a warm cache, send the backup file; it goes in `data/` as `bridge.db`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `better-sqlite3` fails to build | `xcode-select --install`, then `pnpm rebuild better-sqlite3` |
| "Module not found: fs" or SQLite errors in a route | The route is missing `export const runtime = "nodejs"` |
| Mic button missing | Not Chrome, or mic permission denied: chrome://settings/content/microphone → allow the site |
| Voice works locally but not on the venue Wi-Fi | Chrome's speech service needs internet; switch to the phone hotspot |
| The vouch recorder won't start on a phone | The page isn't HTTPS. Use the hosted URL or a `cloudflared` tunnel |
| Vouch audio won't play on iPhone | The audio route must support `Range` requests (#21) |
| A stream stops mid-run | The run continues on the server; the page reconnects. If not, reload: `?run=<id>` restores it |
| Every run fails with "Model access failed" | OpenRouter key invalid or out of credits; check `/credits` |
