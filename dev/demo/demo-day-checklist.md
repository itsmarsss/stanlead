# Demo-day checklist

Draft for #33. Submit by **Sun Dec 6, 4:00 PM**; room judging **4:30 PM** (4 minutes); finalist pitches **6:30 PM**. Builds on [07 § Demo-day operations](../docs/07-cache-ops-testing.md#demo-day-operations). The script is [pitch.md](pitch.md).

Fallback order, best to worst: **live hosted run → pinned demo run (`/?demo=<label>`) → local production build with a copy of the database → `/?mock=1` → the 60-second recording.**

---

## Night before (Sat, by ~11 PM)

- [ ] **#24:** the real Path Card is created and A has sent the bridge link to B. B vouches overnight.
- [ ] Pin the demo run from a live run (a replay can't be pinned):
  ```sh
  npm run cli -- --goal "[DEMO GOAL]" --about "[ONE LINE]" --name "[A's NAME]" \
    --link [A's LINK] --know "[BRIDGE NAME]:3" --live --pin demo
  ```
- [ ] Pin the two backups the same way with `--pin backup-creator` and `--pin backup-job`.
- [ ] Open `/?demo=demo`, `/?demo=backup-creator`, `/?demo=backup-job` on the hosted URL. Each fills the profile and replays phase 1. Tapping the same person as the recording replays phase 2.
- [ ] From the demo run's results, the real card (with the real vouch, once recorded) opens (D25).
- [ ] Live-run 5 random goals and write down the time to the first person. Have a filler line ready.
- [ ] Record the 60-second fallback (the 60-second cut in [pitch.md](pitch.md#60-second-cut)), due by Sun 1 PM at the latest.
- [ ] Fill every `[BRACKET]` in pitch.md. Decide who speaks which beat (table below).

## 2 hours before (~2:30 PM)

- [ ] **`npm run doctor`** on the demo laptop (~30 s): every row PASS or an understood WARN, exit code 0. It checks Node, env names, the database and migrations, disk, the pinned `demo` / `backup-creator` / `backup-job` runs, `ALLOW_MOCK`, `MESSAGING`, `PUBLIC_BASE_URL`, and one tiny live call each to search, both models, a page fetch and Jina. Paste the table in the team chat (it never prints key values).
- [ ] Hosted app is on the latest `main`; `GET /api/health` returns `{"ok":true,"db":true,…}`.
- [ ] `npm run eval` (offline) passes with 0 blocking failures.
- [ ] **Env keys present** in the host's settings and in the laptop's `.env.local` (names only, never paste values anywhere):
  `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG`, `MODEL_VISION`, `SEARCH_PROVIDER` + `SEARCH_API_KEY` (or `EXA_API_KEY`), `SEARCH_FALLBACK` + `SEARCH_FALLBACK_KEY`, `PUBLIC_BASE_URL` (the HTTPS host, so card links work on phones), `DATA_DIR`, `CACHE_PATH`, `ALLOW_MOCK=1`.
- [ ] OpenRouter balance checked with `/credits`: enough for at least 10 live runs.
- [ ] **Local production build** on the demo laptop, with a fresh copy of the hosted `bridge.db` and `audio/`:
  ```sh
  npm ci
  npm run build && npm start          # Windows: npx next start -p 3000
  ```
  `next dev` overwrites the build in `.next`, so build again if anyone ran dev since.
- [ ] Database and audio backed up to a USB stick and a cloud drive.
- [ ] Final Build in Public post drafted ([build-in-public.md](build-in-public.md)); it must be up by **3:30 PM**.
- [ ] Rehearse the 3:00 script with a timer. Log the time in DEVLOG. Cut until it fits with 15 s spare.

## 15 minutes before

- [ ] **`npm run doctor`** again: the providers still answer and latency looks normal (a model over ~5 s means a slow live run: lean on the backups).
- [ ] Browser tabs, in this order: `?demo=demo` (hosted), the bridge's card link on the phone, `?live=1` (hosted), `?demo=backup-creator`, `?demo=backup-job`, `localhost:3000/?demo=demo`, `localhost:3000/?mock=1`.
- [ ] Chrome: microphone allowed for the hosted URL, zoom 110% (125% if the room is big), notifications off, bookmarks bar hidden.
- [ ] Phone hotspot on and remembered; the hosted app loads over it.
- [ ] Phone with the Path Card: unlocked, volume up, auto-lock off. Play the vouch once with headphones to check.
- [ ] The 60-second recording is on the desktop and plays.
- [ ] Press `d` on the app (not in a field) for the debug overlay only if you need run id or timings; press it again before judges look.
- [ ] **Last step before going on: `npm run warm`** with exactly the profile and goal you'll type on stage, so the live run is real but mostly cache hits:
  ```sh
  npm run warm -- --goal "[DEMO GOAL]" --about "[ONE LINE]" --name "[A's NAME]" --link [A's LINK]
  ```
  It runs phase 1 once (~40–60 s) and prints the run id and the cache entries written. It warms the database it runs against: for the local build, run it in the repo; for the hosted app, run it in the service's shell (`railway ssh`, writes `/data/bridge.db`), or if `tsx` isn't in the image, do the same run once from the hosted `?live=1` tab and don't tap. It never completes a run, so nothing is replayed on stage. Don't warm the judge's goal: theirs is live and cold, which is the point.

## During (4:00-minute slot)

| Clock | Beat | Speaker | Fallback cue |
|---|---|---|---|
| 0:00 | Hook (the reply, or the ask + vouch) | [SPEAKER 1] | |
| 0:15 | Problem | [SPEAKER 1] | |
| 0:35 | Input: typing suggestion, goal, **Find who can say yes** | [SPEAKER 2] drives | Hosted slow to load → local tab |
| 0:50 | Orbit: target tabs, source chip, **rejected** list | [SPEAKER 1] talks | |
| 1:15 | Tap [BRIDGE], **Know well**, voice note, **Find my path** | | Tap the same person as the recording so phase 2 replays |
| 1:30 | Results: receipts, Things to talk about, Your voice / Generic | | |
| 1:45 | Path Card: phone vouch, target view, **Book a call** | | No real vouch → a teammate records live |
| 2:05 | What makes it honest | [SPEAKER 2] | |
| 2:25 | Any goal | [SPEAKER 2] | Merged (PR #65) |
| 2:40 | What's next | [SPEAKER 1] | |
| 2:50 | Ask → hand over `?live=1` | [SPEAKER 1] | |
| 3:00 | Judge's live run: they type, then tap names they know | both narrate | No first person by **3:20** → "here's one we ran this morning", switch to a backup tab |
| 3:50 | Close: "Any goal. A source for every link. A real person vouching for you." | [SPEAKER 1] | |

**If things break:**
1. Live run slow: narrate the orbit filling; switch at 3:20.
2. Live run errors: the Error screen has **Use cached demo**; or switch to a backup tab.
3. Wi-Fi or the hosted app is down: hotspot; then the local tab (`localhost:3000/?demo=demo`). Voice and live runs won't work; type and replay.
4. The local build is broken too: `localhost:3000/?mock=1` (recorded fixture streams, no keys needed). Say it's mock data.
5. Everything fails: play the 60-second recording and narrate over it.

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
| **Does it hallucinate connections?** | The model proposes, code decides: every link's quote must be on the page it cites, with both names close to it, or it's thrown out, and the counter shows how many were. |
| **What about privacy?** | It only shows public pages, each cited; screenshots are never stored, your connections file is read in your browser, and you choose who to ask and send every message yourself. |
| **Doesn't this break LinkedIn's terms?** | We never open a LinkedIn page; we use public search-engine results (title and snippet) and cite them as such. |
| **What does a run cost?** | We budgeted ~280k tokens per run; measured fresh runs were 99k tokens and $0.025–0.036, and replays cost almost nothing (DEVLOG Sat 11:55 PM). |
| **What if the target has a common name?** | A page only counts for a target if it names their company, which is how our first live run's namesake link went to zero (D30). |
| **What if I don't know anyone near them?** | It says so, and gives three specific public steps to earn the link, each tied to something the target did; or add a name you know at their company, your LinkedIn export or a mutuals screenshot. |
| **Isn't this LinkedIn mutual connections?** | Those are people you clicked connect with; Bridge starts from a goal, finds who can say yes, proves each link, writes the ask and gets your friend's voice on it. |
| **Isn't this Happenstance or Boardy?** | They search accounts you link or have an AI do the intro; Bridge needs no account linking and the intro carries a real person's voice. |
| **Is the demo staged?** | The first run is a real recorded run replayed to fit the time; nothing is hard-coded, and yours is live. |
| **Why voice?** | How well you know someone is easier to say than to type, and a friend's voice is what makes an intro warm. |
| **What's next?** | Turning vouches into a consented trust graph, so a friend's vouch helps your search; no background scraping (research in `dev/research/passive-graph-engine.md`). |
