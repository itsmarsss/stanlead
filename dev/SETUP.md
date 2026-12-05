# Setup

## Requirements

- **Node 20+** (needs `AbortSignal.any`, `TextDecoderStream`) and npm
- **Chrome** (voice input uses `webkitSpeechRecognition`)
- Build tools for `better-sqlite3` (macOS: `xcode-select --install`)
- `sqlite3` CLI, for backing up the cache (preinstalled on macOS)

## First run

```bash
git clone https://github.com/itsmarsss/hackaistan3.0.git
cd hackaistan3.0
npm install
cp dev/env.example .env.local      # then fill in the keys
mkdir -p data
npm run dev                        # http://localhost:3000
```

No keys yet? Frontend work only needs the mock stream: `npm run mock` (streams `eval/fixtures/demo-trace.jsonl`).

## Keys

| Key | Where to get it | Notes |
|---|---|---|
| `OPENROUTER_API_KEY` | `/credits` in the team Discord channel | One shared key. Never commit or paste it in public channels. Check the balance before bulk eval runs |
| `MODEL_FAST`, `MODEL_STRONG` | openrouter.ai/models | Chosen Saturday night; recorded in DEVLOG.md |
| `SEARCH_API_KEY` | Exa (exa.ai), Tavily (tavily.com) or Brave (brave.com/search/api) | Whichever has free credits. Exa preferred: it returns page text with results |
| `SEARCH_FALLBACK_KEY` | A second one of the above | Used automatically if the first runs out |
| `JINA_API_KEY` | jina.ai (optional) | Raises rate limits on `r.jina.ai` |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build && npm start` | Production build — **use this for the demo** |
| `npm test` | Unit tests (verify, resolve, graph, score, sse parser) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run eval` | Live eval over `eval/goals.json` (~340k tokens per goal, ask before running) |
| `npm run mock` | App against the recorded event stream |

## Useful URLs

| URL | What |
|---|---|
| `/` | The app |
| `/?demo=<label>` | Pre-fills a pinned demo run's profile and goal |
| `/?run=<id>` | Reopens a run (also what the page uses after a reload) |
| `/?live=1` | Forces a live run even if the goal is cached |
| press `d` | Debug overlay: replay flag, step timings, tokens, rejected edges |

## The cache

- Lives at `data/bridge.db` (gitignored). Every search, page and LLM call is cached there, plus every run's events.
- **Deleting it loses all pinned demo runs.** To start fresh without losing pages, delete only the `llm` rows: `sqlite3 data/bridge.db "DELETE FROM kv WHERE kind='llm'"`.
- Back up with `sqlite3 data/bridge.db ".backup bridge-backup.db"` (not `cp`; WAL mode).
- To share a warm cache with a teammate, send them the backup file; it goes in their `data/` as `bridge.db`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `better-sqlite3` fails to build | `xcode-select --install`, then `npm rebuild better-sqlite3` |
| "Module not found: fs" or SQLite errors in a route | The route is missing `export const runtime = "nodejs"` |
| Mic button missing | Not Chrome, or mic permission denied: chrome://settings/content/microphone → allow localhost |
| Voice works locally but not on the venue Wi-Fi | Chrome's speech service needs internet; switch to the phone hotspot |
| Stream stops mid-run | The run continues on the server; the page reconnects automatically. If not, reload: `?run=<id>` restores it |
| Every run fails with "Model access failed" | OpenRouter key invalid or out of credits; check `/credits` |
