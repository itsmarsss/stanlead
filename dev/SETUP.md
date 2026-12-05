# Setup

## Requirements

- **Node 20+** (needs `AbortSignal.any`, `TextDecoderStream`) and npm
- **Chrome** (voice input uses `webkitSpeechRecognition`)
- Build tools for `better-sqlite3` (macOS: `xcode-select --install`)
- `sqlite3` CLI for backing up the database (preinstalled on macOS)
- `gh` CLI, logged in (`gh auth status`), for issues and PRs

## First run

```bash
git clone https://github.com/itsmarsss/hackaistan3.0.git
cd hackaistan3.0
npm install
cp dev/env.example .env.local      # then fill in the keys
mkdir -p data/audio
npm run dev                        # http://localhost:3000
```

No keys yet? Frontend work only needs the mock streams: open **http://localhost:3000/?mock=1**.

## Keys

| Key | Where to get it | Notes |
|---|---|---|
| `OPENROUTER_API_KEY` | `/credits` in the team Discord channel | One shared key. Never commit it or paste it in public channels. Check the balance before the eval or spike |
| `MODEL_FAST`, `MODEL_STRONG` | openrouter.ai/models | Chosen in #3; recorded in DEVLOG.md |
| `SEARCH_API_KEY` | Exa (exa.ai), Tavily (tavily.com) or Brave (brave.com/search/api) | Whichever has free credits. Exa preferred: it returns page text with results |
| `SEARCH_FALLBACK_KEY` | A second one of the above | Used automatically if the first runs out |
| `JINA_API_KEY` | jina.ai (optional) | Raises rate limits on `r.jina.ai` |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build && npm start` | Production build — **use this for the demo** |
| `npm test` | Unit tests |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run cli -- --goal "…" --about "…" --know "Name"` | A headless run in the terminal |
| `npm run eval` | Live eval over `eval/goals.json` (~280k tokens per goal; ask before running) |

## Useful URLs

| URL | What |
|---|---|
| `/` | The app |
| `/?mock=1` | The app against recorded event streams (no keys) |
| `/?demo=<label>` | Pre-fills a pinned demo run's profile and goal |
| `/?run=<id>` | Reopens a run (also what the page uses after a reload) |
| `/?live=1` | Forces a live run even if the goal is cached |
| `/c/<id>` · `/c/<id>?k=<token>` | A Path Card: target view · bridge view |
| `/c/demo` | The mock card (when `ALLOW_MOCK=1`) |
| `/api/health` | Deploy check |

## Hosting (Railway)

Details and the reasons are in [docs/07 § Hosting](docs/07-cache-ops-testing.md#hosting). Set up in #9.

1. Railway → New project → Deploy from GitHub → this repo, branch `main`.
2. Add a **Volume** mounted at `/data`.
3. Variables: everything in `env.example`, plus `DATA_DIR=/data`, `CACHE_PATH=/data/bridge.db`, and `PUBLIC_BASE_URL=https://<app>.up.railway.app`.
4. Keep it at **one instance**.
5. Check `https://<app>.up.railway.app/api/health`.

**Testing the Path Card's mic on a phone against your laptop:** `cloudflared tunnel --url http://localhost:3000` gives you a temporary HTTPS URL. Phones refuse the mic over plain http.

## The database

- Lives at `CACHE_PATH` (`data/bridge.db` locally, `/data/bridge.db` hosted), gitignored. Every search, page and LLM call is cached there, plus every run's events and the Path Cards. Vouch audio is in `DATA_DIR/audio/`.
- **Deleting it loses pinned demo runs and cards.** To start fresh without losing pages, delete only the `llm` rows: `sqlite3 data/bridge.db "DELETE FROM kv WHERE kind='llm'"`.
- Back up with `sqlite3 data/bridge.db ".backup bridge-backup.db"` (not `cp`; WAL mode). Copy `audio/` too.
- To share a warm cache, send the backup file; it goes in `data/` as `bridge.db`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `better-sqlite3` fails to build | `xcode-select --install`, then `npm rebuild better-sqlite3` |
| "Module not found: fs" or SQLite errors in a route | The route is missing `export const runtime = "nodejs"` |
| Mic button missing | Not Chrome, or mic permission denied: chrome://settings/content/microphone → allow the site |
| Voice works locally but not on the venue Wi-Fi | Chrome's speech service needs internet; switch to the phone hotspot |
| The vouch recorder won't start on a phone | The page isn't HTTPS. Use the hosted URL or a `cloudflared` tunnel |
| Vouch audio won't play on iPhone | The audio route must support `Range` requests (#21) |
| A stream stops mid-run | The run continues on the server; the page reconnects. If not, reload: `?run=<id>` restores it |
| Every run fails with "Model access failed" | OpenRouter key invalid or out of credits; check `/credits` |
