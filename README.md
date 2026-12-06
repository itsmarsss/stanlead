# StanLead

**StanLead lets you reach anyone through people you already know.**

Built for creators: our first real user is a student, and the same engine runs a creator's brand deal. The engine is goal-agnostic: the same eight steps work for a PM chat, a brand deal, an agency, an investor or a mentor. It answers the HackAI 3.0 prompt, "a tool that lets you reach people through people you already know", in three parts:

| Prompt | What StanLead does |
|---|---|
| Pick who you want to reach | Finds three named people who can say yes, each with a source and a fit score; you pick one (or name someone in the goal) |
| See who can introduce you | Shows the people around each target; you tap the ones you know; it ranks You → friend → target paths |
| Get things to talk about | Talking points from verified hooks and shared places, plus the ask and the opener in your own voice |

## How it works

```
goal + one link ──▶ targets ──▶ orbit ──▶ honesty gate ──▶ you tap ──▶ path, talking points, messages ──▶ Path Card
 (GitHub, Stan,     (3 who can   (people    (quote must be     (who you     (ranked by fit x weakest link)     (friend vouches
  or a name)         say yes)     nearby)    on the page)       know)                                          by voice)
```

1. **You give a goal and one link** (a GitHub, a Stan Store, a personal site, a Linktree, or just a name). StanLead reads who you are and how you write from the page.
2. **It finds who can say yes:** three named targets, each backed by a public source and scored against the goal.
3. **It maps the orbit:** the people around each target, from team pages, podcasts, panels and public search results.
4. **The honesty gate.** Every link is quote-checked in code: the quote has to be on the page, both full names close to it, and the page has to name the target's company. Links that fail are rejected, counted and listed on screen, never shown as connections.
5. **You tap who you know** (and can say how, in a 5-second voice note, or name people up front). Only people you tap become paths.
6. **It writes the path,** things to talk about and the messages in your voice, then makes a **Path Card**: your friend vouches on it by voice. You send everything yourself. (For creators, next: the card as her media kit, with Book a call on her Stan page.)

**A real run:** our teammate Kenny gave his GitHub link and the goal "Get a 20-minute chat with a product manager at Shopify about breaking into PM". StanLead found three Shopify product people (and flagged the best fit as stale: his own farewell post says he left Shopify), read 58 pages, kept 7 links and threw out 1 (a podcast transcript spelled the target "Paul Nushka"). Kenny recognised Nicolas Grasset in the orbit; the path went You → Nicolas → a Shopify PM, and Nicolas vouched by voice on the Path Card.

**Across runs:** in four cold live runs (one per goal), StanLead threw out **29 of 38** candidate links its own model proposed.

## What makes it different

Voice is table stakes; proof isn't.

- **Proof, not plausibility.** Every link is quote-checked against its source, and the rejected count is on screen.
- **It works live.** Several live rounds overnight, a real user's run, a preflight doctor, deterministic targets on a warm cache, and a fallback chain.
- **The judge participates.** Text StanLead from your own phone and get a path back.
- **It catches stale facts.** A target whose own post says they left is flagged and ranked down.
- **Recognition, not import.** We never ask for contacts; you recognise people in the orbit.

## Try it

**Web.** Open the app, type a goal ("Get a 20-minute chat with a product manager at Shopify", or for a creator, "Land a paid brand deal with an indie skincare brand") and paste one link. Watch the orbit fill, click a source chip to see the quote, click **rejected** to see what was thrown out, tap someone you know, then **Find my path**.

**Offline.** Open `/?mock=1` to replay recorded runs with no API keys (needs `ALLOW_MOCK=1`; the names there are synthetic).

**Text StanLead.** Text a goal, then your link or name, then who you already know (or "skip"), then reply with the numbers of the people you know. The path, the talking points, the ask and a Path Card link come back as texts.
- Fake phone: set `ALLOW_MOCK=1` (and `MESSAGING=sim`, the default) and open `/dev/phone`.
- Real iMessage: `MESSAGING=bluebubbles` with a BlueBubbles server on a Mac; setup in [`dev/demo/imessage-setup.md`](dev/demo/imessage-setup.md).

**CLI.** A whole run in the terminal; `--know` taps a person by name with a closeness of 3, 2 or 1:

```sh
pnpm cli --goal "Land a brand deal with an indie skincare brand" \
  --link https://stan.store/yourhandle --know "Jordan Park:3"
```

**Demo day.** `./scripts/demo.sh pin|warm|doctor|smoke|show` wraps the demo commands.

**Preflight.** `pnpm run doctor` is the preflight: env, database, disk, the pinned demo run and one tiny live call to each provider. It prints a table and exits 1 if anything critical failed.

## Run locally

Prerequisites: Node 20 or later, an OpenRouter key and a search API key (Exa and Jina are optional). Mock mode needs no keys.

Copy [`.env.example`](.env.example) to `.env.local` and fill in what you need. Variables, by name:

- Models: `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG`, `MODEL_VISION`, `LLM_REASONING_EFFORT`
- Search and pages: `SEARCH_PROVIDER`, `SEARCH_API_KEY`, `SEARCH_FALLBACK`, `SEARCH_FALLBACK_KEY`, `EXA_API_KEY`, `JINA_API_KEY`, `BLOCK_DOMAINS`, `SNIPPET_ONLY_DOMAINS`, `JINA_DOMAINS`
- App and storage: `PUBLIC_BASE_URL`, `DATA_DIR`, `CACHE_PATH`, `MEMORY`, `ALLOW_MOCK`, `REPLAY_SPEED`, `LOG_LEVEL`
- Text StanLead: `MESSAGING`, `BLUEBUBBLES_URL`, `BLUEBUBBLES_PASSWORD`, `SMS_WEBHOOK_SECRET`
- Tuning: `TARGETS`, `MAX_PAGES_PER_TARGET`, `MAX_PAGES_ASIDE`

```sh
pnpm install
pnpm dev                       # http://localhost:3000
pnpm test                      # 1000+ tests, all passing on main
pnpm typecheck
pnpm eval --no-report          # offline eval on a fake world: free, numbers are synthetic, fails on any hallucinated link
```

`pnpm eval --live` runs the real pipeline over `eval/goals.json` and costs real tokens. For production, use `pnpm build && pnpm start`. The repo also carries a Dockerfile and `railway.json` for a one-instance Railway deploy with a volume at `/data`; steps in [`dev/SETUP.md`](dev/SETUP.md#hosting-railway).

## Honesty rules

Five promises, enforced in code and tests:

1. **No invented connections.** Every link passes the quote check before it is stored, streamed or shown. Rejects are counted and listed.
2. **Paths only go through people you tapped.** A suggestion ("we think you know them") never makes a path by itself.
3. **StanLead never sends anything.** It writes the messages; you send them.
4. **Your own data is labelled as yours.** Anything you told StanLead is shown as "you told StanLead", never as public evidence, and never counted as a verified link.
5. **No fake demo output.** No hard-coded people, links, paths or messages in app code; fixtures live only in tests and mock mode.

**Privacy.** No contact import and no OAuth into your accounts. StanLead never requests a linkedin.com page: it sees public search results (title and snippet) like anyone using a search engine, and cites them as such. People-data brokers are never a source. Memory of who you know is per user and forgettable: on the web it's keyed to your link (a claim, not a login, so anyone who enters the same link sees the names it remembers), on Text StanLead to your number. An untap forgets a person; `MEMORY=0` turns it off. No login agents: StanLead will never log in as you to read your network. Next: with your permission, reading your collaborations through the platforms' official creator APIs.

## Architecture

- One Next.js (App Router, TypeScript) server process, one instance, HTTPS; no queues or workers.
- A run is eight steps in `lib/steps/` (profile, spec, targets, orbit, notes, rank, messages, fallback), each with its own timeout.
- Results stream to the browser over SSE as they arrive; a run keeps going if the browser disconnects.
- Only server code in `lib/` calls the LLM (OpenRouter), web search and page reads, all through one SQLite cache.
- `lib/verify.ts` is the honesty gate: pure functions, unit-tested, never bypassed.
- Taps come back through `POST /know`; phase 2 ranks by fit times the weakest link, then writes the messages.
- SQLite (`better-sqlite3`) holds the cache, runs, events, cards and memory; a cached run replays its stored events.
- Path Cards (`/c/[id]`) open on any phone; Text StanLead drives the same runner over iMessage or the sim.

The full spec is in [`dev/docs/`](dev/docs/) (start with [`03-architecture.md`](dev/docs/03-architecture.md)); every design call after v2 is in [`dev/DECISIONS.md`](dev/DECISIONS.md). The team's working notes start at [`dev/README.md`](dev/README.md).

---

Built at HackAI 3.0 (Dec 5–6 2026, Toronto).
