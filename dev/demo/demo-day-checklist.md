# Demo-day checklist

Draft for #33, rebuilt on the real demo run (`r_dbbaeb5f713f`: Kenny Ro, Shopify PM goal, Nikolai Garnett's voice vouch). Submit by **Sun Dec 6, 4:00 PM**; room judging **4:30 PM** (4 minutes); finalist pitches **6:30 PM**. Builds on [07 § Demo-day operations](../docs/07-cache-ops-testing.md#demo-day-operations). The script is [pitch.md](pitch.md).

Fallback order for the web demo, best to worst: **live hosted run → pinned demo run (`/?demo=<label>`) → local production build with a copy of the database → `/?mock=1` → the 60-second recording.**

Fallback order for the Text StanLead beat, best to worst: **real iMessage (BlueBubbles, `MESSAGING=bluebubbles`, only if its smoke test passed) → the simulated phone at `/dev/phone` (`MESSAGING=sim`, `ALLOW_MOCK=1`) → `/?demo=demo` replay on the laptop (say "the same flow, on the web") → `/?mock=1` (say "mock data").** Setup for the first two: [imessage-setup.md](imessage-setup.md).

**Non-negotiables for the hosted app:**
- `PUBLIC_BASE_URL` is the **HTTPS deploy URL** (`https://[HOST]`), not `localhost`. Path Card links in texts and on phones are built from it; with it unset they point at `http://localhost:$PORT` (live smoke 2, defect 9). `pnpm run doctor` warns on localhost in production or on Railway, and when `PORT` is set and a localhost `PUBLIC_BASE_URL` names another port (live round 4: links said :3000 while the server ran on :3161).
- `MEMORY=0` on the demo host (recommended): on the web, memory is keyed to the link you enter, not a login, so anyone entering the same link on a public host sees its remembered names (D40). `MEMORY=1` (the default) only if the "StanLead remembers" beat is rehearsed and kept.
- The demo run is **pinned** (`./scripts/demo.sh pin`) **on the hosted database**, not only on a laptop. A replay can't be pinned; pin from a live run.

**Demo commands.** Everything goes through `./scripts/demo.sh` (the demo profile, goal and `--know` live in the script, not in shell history; in the Railway shell it wraps itself in `as-app`):

```sh
./scripts/demo.sh pin      # live run of Kenny's goal with --know "Nikolai Garnett", pinned as demo
./scripts/demo.sh warm     # phase 1 of the same profile, so the stage run is mostly cache hits
./scripts/demo.sh doctor   # preflight, including the pinned demo run
./scripts/demo.sh smoke https://[HOST]   # health + mock stream against a deploy
./scripts/demo.sh show     # pinned run ids and their replay links
```

**Stage rule: press 2 on Nikolai** (Know a bit). The pinned run tapped him at closeness 2; Know well (1) won't match the recording and phase 2 won't replay.

---

## Night before (Sat, by ~11 PM)

- [x] **#24:** the real Path Card (`zcbf-LQGr0`) is created, Kenny sent it to Nikolai, and Nikolai recorded his voice vouch (level Intro). Not accepted yet.
- [ ] Pin the demo run from a live run (a replay can't be pinned), **against the hosted database**: `./scripts/demo.sh pin` in the service's shell (`railway ssh`, writes `/data/bridge.db`), or pin locally and copy `bridge.db` + `audio/` up. It runs Kenny's profile (GitHub link, name, one-line about) and goal with `--know "Nikolai Garnett"`. Check the feed says "Checking Nikolai Garnett, who you said you know".
- [ ] `./scripts/demo.sh show`: note the run id and replay link; open `/?demo=demo` and check targets, the 58 / 7 / 1 counter and the "Paul Nuhort" rejected link match pitch.md.
- [ ] "StanLead remembers" is cut unless rehearsed (it needs `MEMORY=1`): a *live* second goal from the same GitHub link whose orbit brings back Nikolai with "You told StanLead you know Nikolai Garnett". Replays drop memory suggestions (D40). Works twice → mark it in pitch.md; otherwise leave it out.
- [ ] Text StanLead: do [imessage-setup.md](imessage-setup.md) on the Mac and its 3 smoke tests. Time the real round trip (smoke test 3) and put it in pitch.md. If it fails or isn't run, the stage uses the simulated phone at `/dev/phone` and says "on our simulated phone, under a minute".
- [ ] Optional backup: `./scripts/demo.sh pin backup-creator` after changing the profile in the script to a creator's brand-deal goal (then change it back). The close shows it only if it's pinned, and says "a pinned creator run".
- [ ] Open `/?demo=demo` (and `/?demo=backup-creator` if pinned) on the hosted URL. Each fills the profile and replays phase 1. Tapping the same person as the recording replays phase 2.
- [ ] From the demo run's results, the real card opens with Nikolai's recorded vouch, level Intro (card `zcbf-LQGr0` on the run as pinned now; D25).
- [ ] Live-run 5 random goals and write down the time to the first person. Have a filler line ready.
- [ ] Record the 60-second fallback (the 60-second cut in [pitch.md](pitch.md#60-second-cut)), due by Sun 1 PM at the latest.
- [ ] Fill every `[BRACKET]` in pitch.md that doesn't depend on the re-pin. Decide who speaks which beat (table below).
- [x] **Recognition yield, the human experiment (PRODUCT-NOTES §8):** done for one teammate. Kenny ran his own goal and recognised Nikolai Garnett; Nikolai vouched by voice (DEVLOG "first real recognition test"). The hook opens on that. Other teammates' runs go in the real-users bracket only if measured.

## Sun morning, after the 6 AM backend merges

- [ ] **Re-pin after the 6 AM backend merges:** pull `main`, redeploy, `./scripts/demo.sh smoke https://[HOST]`, then `./scripts/demo.sh pin` on the hosted DB. Paths and scores can change.
- [ ] Re-read the replay and fill pitch.md's **Lorinda Chaney**, **Paul Neuhart** and **0.09 and 0.07**; re-check 58 / 7 / 1, the stale flag on Cole and the "Paul Nuhort" rejection. If any number moved, update pitch.md and deck slide 5 to match.
- [ ] If the re-pinned Path 1 differs from the card's path, check the results still open the card with Nikolai's vouch; if not, Nikolai records the vouch again on the new card.

## 2 hours before (~2:30 PM)

- [ ] **`./scripts/demo.sh doctor`** on the demo laptop (1.5 s on the dev laptop, DEVLOG) and in the hosted service's shell: every row PASS or an understood WARN, exit code 0. It checks Node, env names, the database and migrations, disk, the pinned `demo` run, `ALLOW_MOCK`, `MESSAGING`, `PUBLIC_BASE_URL`, and one tiny live call each to search, both models, a page fetch and Jina. Paste the table in the team chat (it never prints key values).
- [ ] Hosted app is on the latest `main`; `GET /api/health` returns `{"ok":true,"db":true,…}` with `version` = the latest commit.
- [ ] **After every deploy:** `./scripts/demo.sh smoke https://[HOST]` from the laptop: health, `/`, and 5 s of the mock stream through Railway's proxy, exit 0. A failure → roll back (Deployments → last good → Redeploy) and smoke again; don't fix forward before the demo. Runbook: [DEPLOY.md](../docs/DEPLOY.md).
- [ ] In the Railway shell (`railway ssh`), use `./scripts/demo.sh …`: it prefixes `as-app` itself, so files on the volume stay owned by the app user. Any other command gets `as-app` by hand.
- [ ] `pnpm eval` (offline) passes with 0 blocking failures.
- [ ] **Env keys present** in the host's settings and in the laptop's `.env.local` (names only, never paste values anywhere):
  `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG`, `MODEL_VISION`, `SEARCH_PROVIDER` + `SEARCH_API_KEY` (or `EXA_API_KEY`), `SEARCH_FALLBACK` + `SEARCH_FALLBACK_KEY`, `PUBLIC_BASE_URL` (the HTTPS host, so card links work on phones), `DATA_DIR`, `CACHE_PATH`, `ALLOW_MOCK=1`, `MEMORY=0` (see Non-negotiables). For real iMessage also `MESSAGING=bluebubbles`, `BLUEBUBBLES_URL`, `BLUEBUBBLES_PASSWORD`, `SMS_WEBHOOK_SECRET`.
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

- [ ] **`./scripts/demo.sh doctor`** again (laptop and hosted): the providers still answer and latency looks normal (a model over ~5 s means a slow live run: lean on the backups).
- [ ] Browser tabs, in this order: `?demo=demo` (hosted), Nikolai's card link on the phone, `/dev/phone` on the sim deploy (Text StanLead), `?live=1` (hosted), `?demo=backup-creator` (if pinned), `localhost:3000/?demo=demo`, `localhost:3000/?mock=1`.
- [ ] Text StanLead: the Mac is plugged in with `caffeinate -dimsu` running; text "new" to the StanLead Apple ID from a teammate's phone and get "Fresh start…" back (only if the smoke test passed; otherwise `/dev/phone` answers "new" the same way). The card with [STANLEAD TEXT ADDRESS] is printed for the judge.
- [ ] Chrome: microphone allowed for the hosted URL, zoom 110% (125% if the room is big), notifications off, bookmarks bar hidden.
- [ ] Phone hotspot on and remembered; the hosted app loads over it.
- [ ] Phone with Nikolai's Path Card: unlocked, volume up, auto-lock off. Play the vouch once with headphones to check.
- [ ] The 60-second recording is on the desktop and plays.
- [ ] Press `d` on the app (not in a field) for the debug overlay only if you need run id or timings; press it again before judges look.
- [ ] **Last step before going on, while doctor still shows Search PASS: `./scripts/demo.sh warm`**, which runs phase 1 of exactly the demo profile and goal, so a live run is real but mostly cache hits (D41: on a warm cache the same inputs pick the same targets). If Search shows WARN or FAIL, the primary provider is failing and a warm-up would fill the fallback's cache instead (#81): wait a minute, run doctor again, then warm. It warms the database it runs against (repo for the local build, Railway shell for hosted). It never completes a run, so nothing is replayed on stage. Don't warm the judge's goal.

## During (4:00-minute slot)

| Clock | Beat | Speaker | Fallback cue |
|---|---|---|---|
| 0:00 | Hook: "Last night our teammate Kenny ran his own goal, recognised Nikolai near Shopify's product team, and Nikolai vouched by voice. Here's the ask and the vouch." (no reply claimed) | [SPEAKER 1] | Phone won't load the card → laptop `/c/…` tab |
| 0:15 | Reach anyone through people you already know; built for creators, first used by a student | [SPEAKER 1] | |
| 0:30 | Input: his GitHub link + goal, **Find who can say yes** | [SPEAKER 2] drives | Hosted slow to load → local tab |
| 0:40 | Targets: click between tabs; Cole's farewell post, "StanLead caught it" | | No stale label on the tab → say it over the results (Cole has no path on top) |
| 1:00 | Orbit: source chip, **rejected** list; "58 pages, 7 kept, 1 thrown out: 'Paul Nuhort'" | | |
| 1:20 | Tap Nikolai on Paul's tab, **press 2 (Know a bit)**, **Find my path** | | Pressed 1 by mistake → untap, press 2 |
| 1:30 | Results: "1 who can say yes · 2 who can introduce you · 3 what to say"; receipt (a post Paul shared names Nikolai on the Shopify Foundations team); messages | | |
| 1:55 | Path Card: play Nikolai's real vouch; ladder at Vouched | | Audio won't play → laptop card tab |
| 2:15 | Text StanLead: hand a judge the phone; "on our simulated phone, under a minute" | [SPEAKER 2] | iMessage silent 10 s → `/dev/phone` tab |
| 2:40 | Close: for creators (brand deal; backup-creator run only if pinned), "29 of 38 thrown out across four cold runs" | [SPEAKER 1] | Running long → drop the backup-creator tab |
| 3:00 | Questions while the judge's texts arrive (~43 s end to end on the sim); read the Path Card text aloud | both | Nothing by 3:30 → "here's the same flow on the web", open `?demo=demo` |
| 3:50 | Close: "A source for every link. A real person vouching for you." | [SPEAKER 1] | |

**If things break:**
1. Live run slow: narrate the orbit filling; switch at 3:20.
2. Live run errors: the Error screen has **Use cached demo**; or switch to a backup tab.
3. Wi-Fi or the hosted app is down: hotspot; then the local tab (`localhost:3000/?demo=demo`). Voice and live runs won't work; type and replay.
4. The local build is broken too: `localhost:3000/?mock=1` (recorded fixture streams, no keys needed). Say it's mock data.
5. Everything fails: play the 60-second recording and narrate over it.
6. Text StanLead: real iMessage → `/dev/phone` → `?demo=demo` replay → `?mock=1` (see the order at the top). A Cloudflare URL changes when BlueBubbles restarts; re-check the webhook if replies stop.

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
| **How do you know it's not hallucinated?** | The model only proposes; code decides: a link counts only if its quote is on the cited page, both full names are near it (a surname alone never counts, D35) and the page names the target's company (D30). In this run it kept 7 and threw out 1 (a transcript spelled him "Paul Nuhort"); across four cold runs, 29 of 38 thrown out. Click **rejected** to see every one. |
| **Privacy? LinkedIn's terms?** | We use search-engine results (title and snippet) only and never request a linkedin.com page; everything you add yourself (a connections file, a screenshot, a tap) is labelled as yours and never shown as public evidence (D29); memory of who you know is per user and forgettable, keyed to your link on the web (not a login) and to your number on Text StanLead (untap or "I don't know them" forgets that person; `MEMORY=0` turns it off; D40); you send every message yourself. |
| **What does a run cost?** | Measured fresh runs were 99k tokens and $0.025–0.036, against a 280k-token budget (DEVLOG Sat 11:55 PM); replays and warm reruns are mostly cache hits. D38 added one fast call per run since; [CHECK a fresh run's cost in the debug overlay]. |
| **What if there's no path?** | It says so and gives an earn-a-link plan: three steps, each naming one dated, sourced thing the target did ("she ran November 25", never "attend" a past event), under 30 words each, no "engage with their content". |
| **Same inputs, same answer?** | Yes on a warm cache: target choice is deterministic code (D41); the agency goal picked the same three people with identical reasons on warm runs 2 and 3. A cold run that times out on a slow page can find more people next time, never fewer. |
| **What if the target has a common name?** | A page only counts if it names their company (D30); on your own side, a page must be one of your links or name your org or handle (D35). Tonight: 0 namesake links on the user's side in 9 runs, 14 namesake pages rejected. |
| **Isn't this LinkedIn mutual connections?** | Those are people you clicked connect with; StanLead starts from a goal, finds who can say yes, proves each link, writes the ask in your voice and gets your friend's voice on it. |
| **Isn't this Happenstance or Boardy?** | They search accounts you link or have an AI do the intro; StanLead needs no account linking and the intro carries a real person's voice. |
| **Is the demo staged?** | The run is our teammate Kenny's real run from last night, replayed to fit the time; Nikolai's vouch is his real voice. Nothing is hard-coded, and your text to StanLead is live. |
| **Did Lorinda reply?** | Not yet: the card is vouched, not accepted. We only show what happened. |
| **Why voice?** | You send the ask yourself; your friend's spoken vouch is what makes an intro warm. |
| **Why creators?** | We built it for creators: the same engine runs a creator's brand deal from her Stan link. Our first real user happened to be a student; the goal is the only thing that changed (D34). Next for creators: the Path Card as her media kit, with Book a call on her Stan page. |
| **What if I don't know anyone in the orbit?** | We ask you first. If a name you give is publicly linked to the target, it's a path; if not, you get the most specific sourced way in, not a dead end (D49). |
| **Do you log into my accounts?** | Never. Next, with your permission, StanLead reads your collaborations through the platforms' own creator APIs, never by logging in as you. |
| **What's next?** | Next, with your permission, StanLead reads your collaborations through the platforms' own creator APIs, never by logging in as you. Then turning vouches into a consented trust graph; no background scraping (research only, `dev/research/passive-graph-engine.md`). |
