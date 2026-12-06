# Demo-day checklist

Draft for #33, refreshed after the Sun Dec 6 build. Submit by **Sun Dec 6, 4:00 PM**; room judging **4:30 PM** (4 minutes); finalist pitches **6:30 PM**. Builds on [07 § Demo-day operations](../docs/07-cache-ops-testing.md#demo-day-operations). The script is [pitch.md](pitch.md).

Fallback order for the web demo, best to worst: **live hosted run → pinned demo run (`/?demo=<label>`) → local production build with a copy of the database → `/?mock=1` → the 60-second recording.**

Fallback order for the Text Bridge beat, best to worst: **real iMessage (BlueBubbles, `MESSAGING=bluebubbles`) → the fake phone at `/dev/phone` (`MESSAGING=sim`, `ALLOW_MOCK=1`) → `/?demo=demo` replay on the laptop (say "the same flow, on the web") → `/?mock=1` (say "mock data").** Setup for the first two: [imessage-setup.md](imessage-setup.md).

**Non-negotiables for the hosted app:**
- `PUBLIC_BASE_URL` is the **HTTPS deploy URL** (`https://[HOST]`), not `localhost`. Path Card links in texts and on phones are built from it; with it unset they point at `http://localhost:$PORT` (live smoke 2, defect 9). `pnpm run doctor` warns on localhost in production or on Railway, and when `PORT` is set and a localhost `PUBLIC_BASE_URL` names another port (live round 4: links said :3000 while the server ran on :3161).
- `MEMORY=1` (the default; `MEMORY=0` turns off "Bridge remembers", D40).
- The demo run is **pinned** (`--pin demo`) **on the hosted database**, not only on a laptop. A replay can't be pinned; pin from a live run.

---

## Night before (Sat, by ~11 PM)

- [ ] **#24:** the real Path Card is created and A has sent the bridge link to B. B vouches overnight.
- [ ] Pin the demo run from a live run (a replay can't be pinned), **against the hosted database** (run it in the service's shell, `railway ssh`, which writes `/data/bridge.db`; or pin locally and copy `bridge.db` + `audio/` up). The creator's identity is her Stan Store link, so `--link` is her `https://stan.store/[HANDLE]` (step 1 reads it, and **Book a call** on the card goes there). Style samples come from her links (step 1 keeps short passages of her own writing), so include a link with her words on it, e.g. [a newsletter or blog URL]; with none, the debug overlay says "No writing samples from your links" and Your voice reads like Generic (D38):
  ```sh
  pnpm cli --goal "[DEMO GOAL: skincare brand deal]" \
    --link https://stan.store/[HANDLE] --know "[BRIDGE NAME]:3" --live --pin demo
  ```
  No `--name` or `--about`: the front door is a goal plus one link, and step 1 reads her name off the page (D48). Check the feed says "Reading your page… you're [CREATOR]"; if it stays "You", add `--name "[CREATOR]"`. `--know` is the "who you already know" answer (D49): the feed should say "Checking [BRIDGE NAME], who you said you know".
- [ ] Check the pinned run: does it have a shared place (Things to talk about shows "You and [TARGET] both took part in …")? If not, cut that line from the pitch (pitch.md 1:25).
- [ ] Rehearse "Bridge remembers" (pitch.md 2:15): a *live* second goal for the same owner whose orbit brings back [BRIDGE] with "You told Bridge you know …". Replays drop memory suggestions (D40), so this must be live. Write down the goal that works, or cut the beat.
- [ ] Text Bridge: do [imessage-setup.md](imessage-setup.md) on the Mac and its 3 smoke tests. Time the real round trip (smoke test 3) and put it in pitch.md. If it fails, keep the sim deploy with `/dev/phone` ready.
- [ ] Pin the two backups the same way with `--pin backup-creator` and `--pin backup-job`.
- [ ] Open `/?demo=demo`, `/?demo=backup-creator`, `/?demo=backup-job` on the hosted URL. Each fills the profile and replays phase 1. Tapping the same person as the recording replays phase 2.
- [ ] From the demo run's results, the real card (with the real vouch, once recorded) opens (D25).
- [ ] Live-run 5 random goals and write down the time to the first person. Have a filler line ready.
- [ ] Record the 60-second fallback (the 60-second cut in [pitch.md](pitch.md#60-second-cut)), due by Sun 1 PM at the latest.
- [ ] Fill every `[BRACKET]` in pitch.md. Decide who speaks which beat (table below).
- [ ] **Recognition yield, the human experiment (PRODUCT-NOTES §8, before 10 AM at the latest):** each teammate runs one real goal of their own (their own link, a real target) and writes down whether they recognised anyone in the orbit, and whether a name they gave (D49) turned into a path. Nobody has measured this: every live round used fictional personas. Decide the hook from it: someone recognised → open on the warm intro; nobody → open on the honest "warmest possible cold approach" line. Write the call in DEVLOG.

## 2 hours before (~2:30 PM)

- [ ] **`pnpm run doctor`** on the demo laptop (1.5 s on the dev laptop, DEVLOG) and in the hosted service's shell: every row PASS or an understood WARN, exit code 0. It checks Node, env names, the database and migrations, disk, the pinned `demo` / `backup-creator` / `backup-job` runs, `ALLOW_MOCK`, `MESSAGING`, `PUBLIC_BASE_URL`, and one tiny live call each to search, both models, a page fetch and Jina. Paste the table in the team chat (it never prints key values).
- [ ] Hosted app is on the latest `main`; `GET /api/health` returns `{"ok":true,"db":true,…}` with `version` = the latest commit.
- [ ] **After every deploy:** `pnpm smoke https://[HOST]` from the laptop: health, `/`, and 5 s of the mock stream through Railway's proxy, exit 0. A failure → roll back (Deployments → last good → Redeploy) and smoke again; don't fix forward before the demo. Runbook: [DEPLOY.md](../docs/DEPLOY.md).
- [ ] In the Railway shell (`railway ssh`), prefix every command with `as-app` (`as-app pnpm run doctor`, `as-app pnpm warm …`, `as-app pnpm cli … --pin demo`), so files on the volume stay owned by the app user.
- [ ] `pnpm eval` (offline) passes with 0 blocking failures.
- [ ] **Env keys present** in the host's settings and in the laptop's `.env.local` (names only, never paste values anywhere):
  `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG`, `MODEL_VISION`, `SEARCH_PROVIDER` + `SEARCH_API_KEY` (or `EXA_API_KEY`), `SEARCH_FALLBACK` + `SEARCH_FALLBACK_KEY`, `PUBLIC_BASE_URL` (the HTTPS host, so card links work on phones), `DATA_DIR`, `CACHE_PATH`, `ALLOW_MOCK=1`, `MEMORY=1` (or unset). For real iMessage also `MESSAGING=bluebubbles`, `BLUEBUBBLES_URL`, `BLUEBUBBLES_PASSWORD`, `SMS_WEBHOOK_SECRET`.
- [ ] OpenRouter balance checked with `/credits`: enough for at least 10 live runs.
- [ ] **Local production build** on the demo laptop, with a fresh copy of the hosted `bridge.db` and `audio/`:
  ```sh
  pnpm install --frozen-lockfile
  pnpm build && pnpm start          # Windows: pnpm exec next start -p 3000
  ```
  `next dev` overwrites the build in `.next`, so build again if anyone ran dev since.
- [ ] Database and audio backed up to a USB stick and a cloud drive.
- [ ] Final Build in Public post drafted ([build-in-public.md](build-in-public.md)); it must be up by **3:30 PM**.
- [ ] Rehearse the 3:00 script with a timer. Log the time in DEVLOG. Cut until it fits with 15 s spare.

## 15 minutes before

- [ ] **`pnpm run doctor`** again (laptop and hosted): the providers still answer and latency looks normal (a model over ~5 s means a slow live run: lean on the backups).
- [ ] Browser tabs, in this order: `?demo=demo` (hosted), the bridge's card link on the phone, a second `?demo=demo` at the results (for "Bridge remembers"), `/dev/phone` on the sim deploy (Text Bridge fallback), `?live=1` (hosted), `?demo=backup-creator`, `?demo=backup-job`, `localhost:3000/?demo=demo`, `localhost:3000/?mock=1`.
- [ ] Text Bridge: the Mac is plugged in with `caffeinate -dimsu` running; text "new" to the Bridge Apple ID from a teammate's phone and get "Fresh start…" back. The card with [BRIDGE TEXT ADDRESS] is printed for the judge.
- [ ] Chrome: microphone allowed for the hosted URL, zoom 110% (125% if the room is big), notifications off, bookmarks bar hidden.
- [ ] Phone hotspot on and remembered; the hosted app loads over it.
- [ ] Phone with the Path Card: unlocked, volume up, auto-lock off. Play the vouch once with headphones to check.
- [ ] The 60-second recording is on the desktop and plays.
- [ ] Press `d` on the app (not in a field) for the debug overlay only if you need run id or timings; press it again before judges look.
- [ ] **Last step before going on, while `pnpm run doctor` still shows Search PASS: `pnpm warm`** with exactly the profile and goal you'll type on stage, so the live run is real but mostly cache hits (D41: on a warm cache the same inputs pick the same targets):
  ```sh
  pnpm warm --goal "[DEMO GOAL]" --link https://stan.store/[HANDLE]
  ```
  Also warm the "Bridge remembers" second goal the same way. If Search shows WARN or FAIL, the primary search provider is failing and a warm-up would fill the fallback's cache instead (#81): wait a minute, run doctor again, then warm.
  It runs phase 1 once (~40–60 s) and prints the run id and the cache entries written. It warms the database it runs against: for the local build, run it in the repo; for the hosted app, run it in the service's shell (`railway ssh`, writes `/data/bridge.db`), or if `tsx` isn't in the image, do the same run once from the hosted `?live=1` tab and don't tap. It never completes a run, so nothing is replayed on stage. Don't warm the judge's goal: theirs is live and cold, which is the point.

## During (4:00-minute slot)

| Clock | Beat | Speaker | Fallback cue |
|---|---|---|---|
| 0:00 | Hook (the reply, or the ask + vouch) | [SPEAKER 1] | |
| 0:15 | Problem, for a creator | [SPEAKER 1] | |
| 0:30 | Input: paste her Stan link, say the brand-deal goal, **Find who can say yes**; no name or about typed ("Bridge reads her name off the page") | [SPEAKER 2] drives | Hosted slow to load → local tab |
| 0:45 | Ask who you know: she names [BRIDGE]; point at "Checking [BRIDGE], who you said you know" | [SPEAKER 1] talks | No names field on the input → say the line, point at the feed line |
| 0:55 | Orbit: target tabs, source chip, **rejected** list; "215 pages, 9 verified, 29 rejected" | | |
| 1:10 | Tap [BRIDGE], **Know well**, voice note, **Find my path** | | Tap the same person as the recording so phase 2 replays |
| 1:25 | Results: receipts, shared place in Things to talk about | | No shared place in the pinned run → point at a sourced talking point |
| 1:40 | Your voice / Generic, opener length | | |
| 1:55 | Path Card: phone vouch, target view, **Book a call** (her Stan page) | | No real vouch → a teammate records live |
| 2:15 | Bridge remembers: second goal, the remembered chip glows | [SPEAKER 2] | Person doesn't appear by 2:25 → move on, say it at 2:30 |
| 2:30 | Text Bridge: hand a judge the phone | [SPEAKER 2] | iMessage silent 10 s → `/dev/phone` tab |
| 2:50 | Close: any ask (agency, investor, mentor), the ask; "next: creator APIs with your permission, never logging in as you" | [SPEAKER 1] | Running long → drop the tally |
| 3:00 | Questions while the judge's texts arrive (~43 s end to end on the sim); read the Path Card text aloud | both | Nothing by 3:30 → "here's the same flow on the web", open `?demo=demo` |
| 3:50 | Close: "A source for every link. A real person vouching for you." | [SPEAKER 1] | |

**If things break:**
1. Live run slow: narrate the orbit filling; switch at 3:20.
2. Live run errors: the Error screen has **Use cached demo**; or switch to a backup tab.
3. Wi-Fi or the hosted app is down: hotspot; then the local tab (`localhost:3000/?demo=demo`). Voice and live runs won't work; type and replay.
4. The local build is broken too: `localhost:3000/?mock=1` (recorded fixture streams, no keys needed). Say it's mock data.
5. Everything fails: play the 60-second recording and narrate over it.
6. Text Bridge: real iMessage → `/dev/phone` → `?demo=demo` replay → `?mock=1` (see the order at the top). A Cloudflare URL changes when BlueBubbles restarts; re-check the webhook if replies stop.

If asked: *"The first run is a real run, replayed from the cache to fit 4 minutes. Yours is live."*

## After

- [ ] Submit by **4:00 PM**: repo link, the video, the description. (If judging is after submission, this happens before the room.)
- [ ] Final Build in Public post is up (by 3:30 PM) and linked as a comment on #34.
- [ ] Write the demo outcome in DEVLOG: rehearsal times, what the judges asked, what broke.
- [ ] Finalist? Same 4 minutes, zoom 125%, slower narration. Re-check the hotspot and the tabs.
- [ ] Don't post any judge's or stranger's orbit or name without their OK.

---

## Judges' likely questions

One line each. Longer answers are in [02 § Likely judge questions](../docs/02-demo-and-story.md#likely-judge-questions).

| Question | Answer |
|---|---|
| **How do you know it's not hallucinated?** | The model only proposes; code decides: a link counts only if its quote is on the cited page, both full names are near it (a surname alone never counts, D35) and the page names the target's company (D30). Across four live runs tonight that threw out 39 candidates and kept 11; click **rejected** to see every one. |
| **Privacy? LinkedIn's terms?** | We use search-engine results (title and snippet) only and never request a linkedin.com page; everything you add yourself (a connections file, a screenshot, a tap) is labelled as yours and never shown as public evidence (D29); memory of who you know is per user and forgettable (untap or "I don't know them" forgets that person; `MEMORY=0` turns it off; D40); you send every message yourself. |
| **What does a run cost?** | Measured fresh runs were 99k tokens and $0.025–0.036, against a 280k-token budget (DEVLOG Sat 11:55 PM); replays and warm reruns are mostly cache hits. D38 added one fast call per run since; [CHECK a fresh run's cost in the debug overlay]. |
| **What if there's no path?** | It says so and gives an earn-a-link plan: three steps, each naming one dated, sourced thing the target did ("she ran November 25", never "attend" a past event), under 30 words each, no "engage with their content". |
| **Same inputs, same answer?** | Yes on a warm cache: target choice is deterministic code (D41); the agency goal picked the same three people with identical reasons on warm runs 2 and 3. A cold run that times out on a slow page can find more people next time, never fewer. |
| **What if the target has a common name?** | A page only counts if it names their company (D30); on your own side, a page must be one of your links or name your org or handle (D35). Tonight: 0 namesake links on the user's side in 9 runs, 14 namesake pages rejected. |
| **Isn't this LinkedIn mutual connections?** | Those are people you clicked connect with; Bridge starts from a goal, finds who can say yes, proves each link, writes the ask in your voice and gets your friend's voice on it. |
| **Isn't this Happenstance or Boardy?** | They search accounts you link or have an AI do the intro; Bridge needs no account linking and the intro carries a real person's voice. |
| **Is the demo staged?** | The first run is a real recorded run replayed to fit the time; nothing is hard-coded, and your text to Bridge is live. |
| **Why voice?** | Your writing voice from a style card, so the ask sounds like you; your friend's spoken vouch, because that's what makes an intro warm. |
| **Why creators?** | Her Stan link is her identity: Bridge reads it to learn who she is, and the brand books a call on it. Same tool for an agency, an investor or a mentor (D34). |
| **What if I don't know anyone in the orbit?** | We ask you first. If a name you give is publicly linked to the target, it's a path; if not, you get the most specific sourced way in, not a dead end (D49). |
| **Do you log into my accounts?** | Never. Next, with your permission, Bridge reads your collaborations through the platforms' own creator APIs, never by logging in as you. |
| **What's next?** | Next, with your permission, Bridge reads your collaborations through the platforms' own creator APIs, never by logging in as you. Then turning vouches into a consented trust graph; no background scraping (research only, `dev/research/passive-graph-engine.md`). |
