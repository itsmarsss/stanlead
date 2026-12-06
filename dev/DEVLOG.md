# Devlog

Newest entries at the top. Short is fine. Good entries double as Build in Public material, so mark anything that would make a good clip or screenshot with 📸.

**Template**

```
## Sat Dec 5, 7:40 PM — <name>
**Did:** what got done (link issues: #13)
**Numbers:** timings, edge counts, rejection rate, token use — anything measured
**Broke / learned:** surprises, bugs, things that didn't work
**Next:** what you're doing next
📸 (optional) clip or screenshot idea
```

---

## Sun Dec 6 — Claude: the phone is the identity (D67) 📸
**Did:** owners come only from a phone session: the web cookie or the extension's bearer token (`client: "extension"` on verify). Every personal route answers 401 `{ error: "sign_in" }` signed out and ignores `owner`. Links are attributes of the phone (`POST /api/auth/profile`, D57 merge on add, detach on remove; a link on another phone is refused). Signed-out runs have no owner and no memory; taps only remember from the run owner's session. Closes #118, #119.
**Broke / learned:** the old `withMemory` fallback keyed a signed-out run by its profile's first link, so typing someone's GitHub on the home page quietly read their network; and `linkOwner` would have moved a whole phone network to whoever added one of its links. Both closed. Login codes went through Pingram whenever the key was set, even on `MESSAGING=sim`; now only with `MESSAGING=pingram`.
**Numbers:** on a copy of the live DB, a fresh test phone adding the founder's two old links merged 506 rows (504 people, 7 runs, 500 LinkedIn 1st-degree) in one call; a second phone adding the same link got 400.

## Sun Dec 6 — Claude: faces from Exa profile results 📸
**Did:** Exa's `image` on a `linkedin.com/in/<slug>` result is that person's profile photo; `lib/search.ts` keeps it (only `profile-displayphoto` urls on media.licdn.com, never a post's image) and `lib/profile-photos.ts` remembers it by slug, so `PeopleIndex.add` gives anyone met through that profile url a `photoUrl`. Avatars are round everywhere, with initials when there's no photo.
**Broke / learned:** cached searches from before this have no image, so the pinned demo needs a live re-run to show faces.

## Sun Dec 6 — Claude: one palette from #594DE5 (D63) 📸
**Did:** collapsed four stacked palettes in `globals.css` into the one in `dev/brand/palette.md`; tokens replace every hex in app/ and components/ (except the mark, the unused `talk/Npc.tsx` illustration and dev/lab's Tailwind greys); outlines calmed to 1px/1.5px `--line` with soft shadows; dark mode now follows the system when nothing is saved.
**Numbers:** `scripts/contrast.ts`: 46 text/UI pairs, all AA in both themes after three lightness fixes (dark accent 4.41 → 4.58:1 with white, dark accent-strong 3.24 → 5.55:1, light err on bg 4.48 → 4.78:1).
**Broke / learned:** a saved "light" from the old `bridge.theme` key pinned light for dark-mode users; the key is now `stanlead.theme`.

---

## Sun Dec 6 — Claude: phone login (D65) 📸
**Did:** `/login` texts a 6-digit code (hashed, 10 min, 5 tries, per-phone and per-IP limits) and sets an HttpOnly session; the phone's key is Text StanLead's, so texting and the web are one network. Every owner-taking route prefers the session (`ownerFrom`); signed out, claims still work for the demo, but a verified phone can't be typed in. "Link your link too" merges the old `web:` network into the phone. Partly addresses #118/#119.
**Next:** founder: test with a real number once Pingram SMS merges.

---

## Sun Dec 6 — Mars + Claude: real SMS through Pingram (D64) 📸
**Did:** `MESSAGING=pingram`: text StanLead from any phone. Signed webhook at `/api/sms/pingram` into the same conversation engine as iMessage; the number is the login (aliases resolve, so a phone linked on the web sees the same network); STOP/START/HELP handled and opt-outs stored. `sendSms()` exported for phone login codes. Tests use a fake client and locally signed webhooks.
**Next:** founder adds the webhook in the Pingram dashboard and runs `scripts/pingram-smoke.ts` once.

---

## Sun Dec 6 — Claude: LinkedIn photos (D62) 📸
**Did:** the extension now keeps each person's own LinkedIn photo (her connections, mutual cards, search results, profiles): only `media.licdn.com/dms/image` urls, never the ghost avatar, never an insight-line face. Stored as `photo_url` on her CRM and graph rows (newest wins), shown on People, chat cards (web and side panel) and run chips via Avatar. The server never fetches an image.
**Next:** reload the extension and re-sync connections to backfill photos for people already imported.

---

## Sun Dec 6 — Tim + Claude: messages read like a person (round eight)
**Did:** the writing prompt asks for warm, plain messages: a "Hey Ricky," greeting (the bare name read curt; `repairMessages` now adds Hey/Hi even when A's samples have no greeting), what A is interested in and why, then "Would you be up for introducing me?". Softer easy outs, no "Are you comfortable making the intro?", no "you're at Stan with John" dossier line, one name per message, spoken sentences.
**Broke / learned:** live demo toB was "Ricky, you're at Stan with John Hu. … Are you comfortable making the intro? Either way is fine." Tim: robotic and a little rude.

## Sun Dec 6 — Tim + Claude: the Lead carries your edited messages
**Did:** `POST /api/cards` takes optional `edits` ({ toB, forwardable, toD }, additive). A new card freezes the edited text; an existing card takes edits until it's vouched on or accepted. The opened path is now your message plus Create Lead, which opens a modal with each stage (you send B the link, B forwards, D opens the card).
**Broke / learned:** before this, edits in the UI never reached the card: it froze the run's original messages.

## Sun Dec 6 — Tim + Claude: a named target is the goal; new demo is Kenny → Ricky Patel → John Hu
**Did:** fixed two backend bugs found while building the Stan demo. The fit prompt now says a person the goal names *is* the goal, and code floors their fit at 0.85 (`namedFloor`, not when a must-have or an outdated source capped it). The ranking always leads with a named target's best path (`withNamed`), even when the 2-per-introducer limit spent every slot. Re-pointed `scripts/demo.sh` at "Get an intro to John Hu, the CEO of Stan", knowing Ricky Patel, and pinned the local run as `demo`.
**Numbers:** before: John Hu fit 0.3 ("the target himself, not an intermediary") and both paths went to his staff. After (`r_ea8e10fb3018`): John Hu 0.9, path 1 is Kenny → Ricky Patel (Head of Engineering @ Stan, luma.com event page) → John Hu (CEO, stan.store blog), score 0.32.
**Next:** run `./scripts/demo.sh pin` on the hosted db so `/?demo=demo` replays it on stage.

## Sun Dec 6 — Mars + Claude: targets spread across orgs; Exa's LinkedIn results read (D61)
**Did:** validated Tim's target-diversity proposal on our setup (Exa). Built: org decoration stripped ("Datadog 🐶" → Datadog, "- We're Hiring" never an org), bare-name LinkedIn results read with the snippet's headline (`linkedInTitle`), a per-org penalty in the pick that never applies to named people or the goal's own org, and a smaller, org-interleaved fit pool in 5 chunks. Not built: all-LinkedIn queries (fix 1) and the backstop round (fix 4).
**Numbers:** 233 of 270 cached LinkedIn profile results (86%) had bare-name titles under the 20-character quote minimum and never became candidates. Targets step alone, cold, same spec: technology internship 7.9 → 8.2 / 7.8 s, 8 → 40 candidates, 3 orgs either way; Job referrals 5.7 → 5.7 s, 2 → 3 orgs; Shopify PM 10.8 → 12.5 / 13.4 s, still 3 at Shopify (page-hang variance; fit phase 2.6 → 2.0-3.0 s).
**Broke / learned:** Exa's objective already makes content queries return LinkedIn profiles (120 of 136 results on the broad goals), so Tim's Tavily diagnosis doesn't carry over. The orbit's LinkedIn colleague check has the same bare-title blind spot (follow-up).

## Sun Dec 6 — Mars + Claude: proper browser use for the LinkedIn tab (D59)
**Did:** the extension drives its one LinkedIn tab over `chrome.debugger` (CDP): frames forced with screenshots so a background tab renders, real mouse-wheel scrolling in the list's own scroll container until it stops growing, real clicks on Show more / Next (D54's rules unchanged), fallback to page scripts with a log line if Chrome refuses. The sync stops at LinkedIn's own count ("Read N of ~M connections") and, if the list stops short, pages her 1st-degree people search for the rest. A local LinkedIn fixture and a real-Chrome harness (`extension/test/li-fixture.mjs`, `e2e-li-sync.mjs`) prove it.
**Numbers:** real Chrome, scout tab in the background, 237 fixture connections: main read **30**, this build **237 in 25 s** (3 real Show-more clicks); list stuck at 60 → 237 via 24 search pages; debugger refused → 114. Indexer over a 5-page search: main 4 people / 1 page, this build 50 / 5 pages (4 real Next clicks). 0 forbidden presses.
**Broke / learned:** a background tab never runs IntersectionObservers: `window.scrollBy` moves nothing that loads. `Page.captureScreenshot` makes Chrome render the hidden tab (~30 ms a frame), and a mouse event in a hidden tab is only acked once a frame comes, so every input is paired with one. A click at a point outside the viewport does nothing: locate, scroll into view, render, locate again, then click.
📸 before/after: "Read 30 connections" vs "Read 237 of ~237 connections" with Chrome's debugging bar visible.

## Sun Dec 6 — Mars + Claude: orbit coverage fixes 1 and 2 (D60)
**Did:** every orbit name that leaves without a `person.near` or a rejection now says why (`debug` tag `drop:<reason>`). Names that failed only the org check, or the per-page cap, are listed as **seen** (`person.seen`, D60): unverified, last in "Tap anyone you know", never drawn, scored, counted or in a path; a tap runs the know-name check.
**Numbers:** one live re-run of "internships in software" (`r_62f3960f865c`): 29 orbit calls, up to 1,391 output tokens each, 3 names returned in total, all 3 shown, 0 dropped, 0 seen. All 228 cached orbit outputs locally: 98 names, 177 pages with none, max 9 per page, the cap of 12 never reached. 15 local runs' rejections: at most 4 seen names in all.
**Broke / learned:** the proposal read big output-token counts as 10 to 25 names a page; they're the model's reasoning tokens. Thin runs come from pages that name nobody near the target (job boards, guides), so page choice (fixes 3 and 4) matters more than fix 2.

## Sun Dec 6 — Mars + Claude: the orbit spends its time where it's thin (D58)
**Did:** known names are searched once per org, and against each target only when that search names them (fix 3 of Tim's orbit-coverage proposal); a target with under 3 people at 20 s gets 6 more pages, its turned-away results first, and up to 20 s more inside phase 1's 84 s; A's own links that failed get one Jina-only retry (fix 4).
**Numbers:** demo-alt cache-warm re-run: known searches 6 → 4, Samer Fahmy still found via D3:know1, one top-up (Leonice Cheung 2 → 6 people), orbit 36.1 s not partial, phase 1 46.1 s.
**Broke / learned:** steric-tsui.com is a click-to-start portfolio: direct gives a 6-character Next.js shell and Jina 43 characters, so no fetcher reads it. In the original cold run Nicolas Grasset reached Paul Nuschke's org ring from Paul's last wave query ("Shopify" team OR about), not from the known-name searches; in the warm re-run that search returned the same post but it was not read inside Paul's cap (he had 4 people at 20 s, so no top-up), so Nicolas ended as declared-only. Which wave results fit under the cap depends on arrival order.

## Sun Dec 6 — Mars + Claude: /people and one network across links (D57)
**Did:** `/people`: Goals (every run, web or chat, grouped by goal, best path, Open run, Path Card), Leads (want-to-meet and Smart Scout suggestions with their goal and receipts; Met / Keep / Not anymore / Dismiss), Network (search, closeness / tag / source filters, inline closeness, note and tags, contacted, add someone, LinkedIn counts) and Add from extension (install steps with the zip served at `/api/extension`; with the extension, saves appear live within 5 s). Owner aliases: "Also me…" links another of her links, and the extension's own link (new `data-stanlead-owner-link` mark) is offered in one click.
**Broke / learned:** live, the founder's CRM was split: the web chat keyed him `web:github.com/itsmarsss`, the extension `web:linkedin.com/in/kennyxwu`. Linking them on a copy of the database merged 3 rows into 7 → 9 people; Katy Wallin, a Smart Scout lead found under "Beast Games (Prime Video)" in one and "MysticArt Pictures (Beast Games, …)" in the other, needed Smart Scout's related-org rule to become one row (first pass left two). Linking again moved 0: idempotent.
📸 The People page's Goals tab: "You → Nicolas Grasset → Leonice Cheung" with its Path Card, next to the extension saving someone and them appearing under Recently saved.

## Sun Dec 6 — Mars + Claude: her LinkedIn as a graph, StanLead's search net (D56)
**Did:** StanLead now keeps the user's LinkedIn as a graph (`li_people`, `li_links`, `li_jobs`, owner-scoped): 1st degree from the connections sync, 2nd degree around what matters (LinkedIn's people search with the 2nd-degree filter for her company, school, each run's targets' orgs and names; each card's "X, Y & N other mutual connections" line becomes shared links to her connections, never results), 3rd degree on demand. The extension's service worker claims jobs from `/api/li/jobs` while StanLead is open and runs them at D54's pace (≤ 5 pages a keyword, ≤ 8 jobs a session, ≤ 60 pages a day; stops at walls). A run looks each target up the moment it's found: a 2nd-degree target's bridges are tapped with labelled `linkedin` edges ("LinkedIn shows Cole Atkinson as a connection of Maya Lee") through the mutuals booster; a 1st-degree target is a direct path. Chat tools `network_lookup` / `network_status` / `index_network`; routes `/api/li/ingest`, `/graph`, `/status`, `/jobs`; the extension marks the StanLead app (`data-stanlead-extension`) for Tim's "Build my network from LinkedIn" step (docs/06).
**Numbers:** constructed fixtures only (2nd-degree page with four card shapes incl. a linked insight line and a hidden member; 3rd-degree page; the mutuals fix's two insight fixtures); a fake run whose target is 2nd degree with two shared links → two taps, two labelled edges, two A → B → D paths, `edgesVerified` unchanged.
**Broke / learned:** the first card reader picked a facepile's `<li>` as a card on the classic markup; it now takes its people from the mutuals fix's `readMutualCards` (one person per card) and only reads the insight line from the same card. Real linkedin.com was never loaded.

## Sun Dec 6 — Mars + Claude: the chat in the web app (`/chat`)
**Did:** `/chat` is the D55 chat as an app page: her StanLead link once (localStorage), the hello greeting, composer, starters, one Working row, Stop, person / path / messages / nudge cards with the same buttons as the panel, New chat, history per owner. Path cards open their run at `/?run=`, messages make and open the Path Card (`/c/<id>`). Browser tools answer with "That needs the StanLead extension…" plus an install hint; handing them to an installed extension waits on the job route. Built from the teammate's run-screen tokens, `TopBar` and `MiniBackdrop` without touching his files; docs in 06 § /chat.
**Numbers:** one live turn, "Find casting producers at MrBeast": 29 s, 6 steps, 2 sourced leads (Shelby O'Connor, Rachel Mills). 12 new unit tests (reducer, SSE parsing, card mapping, storage, owner, the no-extension answer).
**Broke / learned:** headless Chrome killed right after a write can lose localStorage that hasn't been flushed: wait before closing when a smoke reads it back.

## Sun Dec 6 — Mars + Claude: StanLead is a chat in your browser (D55), LinkedIn mutuals (D54)
**Did:** the extension's side panel is now a chat with StanLead. One-time setup (her link + name + server auto-detected via `/api/health`; one "Allow StanLead to browse for you" that asks for `tabs`, `tabGroups`, `https://*/*`, `http://*/*` once; an optional "Use my LinkedIn too" with the D54 notice), then she just types. `POST /api/chat` runs a tool loop (strong model, ≤ 8 tool calls a turn) over the app as it is: start_run (startOrReplay, her profile from setup), tap, find_paths (phase 2), messages, go_deeper, the CRM, server Scout, web_leads (Smart Scout's search + verify on the server) and client tools in her browser (browse, LinkedIn mutuals, LinkedIn connections sync) through `client_tool` / `POST /api/chat/tool-result`. Cards (people with source links and Save / Know well / Know a bit / Dismiss, paths with the receipt and Write the messages, messages with Copy, nudges) are built from tool results, never from the model's text; buttons go to `POST /api/chat/act` with no model. Opening the panel greets her from this week's nudges (`GET /api/chat/hello`). With LinkedIn on, a new run checks her mutuals with the top two targets by itself and ranks them into paths. Salvaged the stopped LinkedIn work (D54: `/api/crm/import`, `/api/crm/targets`, the LinkedIn body of `/api/run/:id/mutuals`, `evidenceVia: "linkedin"`, the read-only LinkedIn page reader and runner) and fixed its runner, whose `read` counter shadowed its `read()` method, so every LinkedIn pass would have thrown.
**Numbers:** live, headless Chrome for Testing against a temp copy of the database, 22 model calls in all: "Find casting producers at MrBeast" → 3 leads, each quoted from one search result (Katy Wallin from backstage.com, Rachel Mills and Meghan Gallagher from their LinkedIn result snippets), saved as people she may want to meet; "Get me a 20-minute chat with a PM at Shopify" → the model matched her earlier goal and StanLead reopened it (replay of the pinned run, no new research): Leonice Cheung, Keith Dell, Paul Nuschke and the people around them as cards; "I know Gavin Ballard a bit. Find my paths." → tap + phase 2: You → Gavin Ballard → Paul Nuschke first (Gavin hosted Paul on Submarine's Hallway chat), then two org paths through Nicolas Grasset. Next session Gavin showed as "In your network" (memory). 1,291 tests pass, eval PASS.
**Broke / learned:** the first live pass stored two leads with StanLead's internal results-page url as their source: after a `record`, web_leads re-sent the results page as an ordinary page, which skips the one-result check. It now re-runs the search from the cache, drops anything sourced to the results page, and a test pins it.
📸 the side panel: "Find casting producers at MrBeast" → a Working row ticking through searches → three lead cards with their source links.

## Sun Dec 6 — Mars + Claude: Smart Scout searches through StanLead (D53 follow-up)
**Did:** Smart Scout's `search` no longer opens DuckDuckGo in a tab (it served the automated tab a bot check every time, and we don't evade those). `POST /api/crm/agent-step` takes `search` instead of an `observation`, runs StanLead's own `search(query, 8)` and shows the model a results page (numbered title, url, snippet; links = result urls), returned to the extension as `page`. The loop logs "Searched 'X': N results", opens the result the model picks in the Scout tab (LinkedIn results only if allowed in Options), and goes back to the results without moving the tab. Findings on a results page are checked inside one result's block and stored at that result's url, `via: "smart-search"`. No duckduckgo.com permission any more.
**Numbers:** live, headless Chrome for Testing, "casting producers at MrBeast": 3 searches (6, 8, 8 results), then Katy Wallin, Head of Casting for Beast Games Seasons 1–3 (MysticArt Pictures), verified from a snippet with the credits PDF as source; then a real page opened from the results (app.joinroster.co/mrbeast). 13 model calls across two runs, ≤ 6 provider searches (repeats came from the cache). 1225 tests pass, eval PASS.
**Broke / learned:** the fast model searches a few times before it opens a page; a snippet that states a credit verbatim is enough to verify a lead.

## Sun Dec 6 — Mars + Claude: Smart Scout (D53)
**Did:** a goal-driven browser agent in the extension (`smart.html`, `extension/src/smart/`): three missions (enrich my people, find leads for a goal, find connections around my people), a model-in-the-loop step route `POST /api/crm/agent-step` (fast tier, one action per page), and server-side verification of every finding before it's stored (`nameNearQuote`, `acceptEdge` for connections). Leads and connections land as `suggested` rows (never known, rule 2) with Save / Dismiss in the page. Refused actions (submit, buy, follow, connect, message, like, login, checkout) are hidden from the model and refused again by the extension.
**Numbers:** live, 6 model calls: around Ben Gilbert it verified "David Rosenthal, publicly connected to Ben Gilbert" from the Acquired Wikipedia page ("Hosted by Ben Gilbert and David Rosenthal"), 5 page actions in 54 s; 0 dropped.
**Broke / learned:** DuckDuckGo's HTML search shows headless Chrome a bot check; the agent's wall detector caught it every time and stopped without sending the page, but it means the search half needs a visible-Chrome run to verify.
📸 the transcript scrolling while the "StanLead Scout" tab group walks from a Wikipedia page to the podcast's own site.

## Sun Dec 6 — Mars + Claude: "Run Scout in this browser" fixed; extension in Stan's look
**Did:** fixed browser Scout never starting: the panel asked Chrome for `*://*.site/*` host patterns, which aren't inside the manifest's `optional_host_permissions` (`https://*/*`, `http://*/*`), so `chrome.permissions.request` threw "Only permissions specified in the manifest may be requested" as an uncaught error and the panel did nothing. `originsFor` now asks for `https://*.site/*` and `http://*.site/*`, with a test that every origin sits inside the manifest. Every failure now shows in the panel (refused permissions, the worker restarting mid-run, a run that can't start), and an empty plan says why ("Nothing to scout: your saved people only have LinkedIn links, which Scout skips…"). The panel pings the worker every 20 s while a run is live. Popup, side panel, Options and the LinkedIn button/panel redesigned in Stan's look: open-door mark + wordmark header, violet pill primary, tint backgrounds, white cards, segmented control, switches, a log of rows with site initial, host, result and status dot, a progress bar with icon Pause/Stop; light and dark.
**Numbers:** reproduced in a fresh Chrome for Testing profile with nothing pre-granted (the D52 smoke pre-granted the permissions, so it never hit the request); after the fix the request opens Chrome's dialog, and with the permissions granted the loop read 2 saved pages and posted both to `/api/crm/ingest`.
**Broke / learned:** a test build with permissions pre-granted skips the one call that matters; test the real prompt path.

---

## Sun Dec 6 — Mars + Claude: browser Scout, LinkedIn helpers, all mutuals (D52)
**Did:** Scout now runs in the user's Chrome: a service-worker loop started from the side panel opens each saved person's public pages in a visible "StanLead Scout" tab group, reads the visible text, closes the tab, and posts it to the new `POST /api/crm/ingest`, which runs server Scout's per-page step (`learnFromPages`) on that text and keeps only quotes found in it. Social sites are blocked unless allowed per site in Options (with the ToS warning). Opt-in "Save to StanLead" button on LinkedIn profiles; the popup saves a whole page of LinkedIn's mutual-connections list as mutuals of the person it belongs to (`mutuals` now also takes `{ name, headline, url }`).
**Numbers:** live smoke, 1 model call: Paul Nuschke's Submarine post → 3 checked receipts. Real Chrome run (local pages): 3 pages in 20.6 s, stopped at a "Just a moment..." page without sending it. 1184 tests (86 files), eval PASS.
**Broke / learned:** a content script's fetch comes from linkedin.com's origin, which StanLead's CORS refuses, so the LinkedIn button saves through the service worker. Permission prompts need the click's user gesture, so the panel computes the queue before Start and the permission request is the click handler's first await.
📸 The side panel's live log scrolling while the "StanLead Scout" tab group blinks a tab open and shut.

---

## Sun Dec 6 — Mars + Claude: personal CRM backend (Save, People, Scout; D51)
**Did:** `/api/crm/save`, `/api/crm/people`, `/api/crm/scout` (SSE), CORS for the extension; `known_people` grows CRM columns by an in-place `ALTER TABLE`, plus `crm_evidence` and `crm_nudges`. Saved profile urls and handles match orbit people first; saved "want to meet" people become up to 2 named targets in step 2. Scout is server-side and open-web only.
**Numbers:** live smoke, 3 saves + scout limit 2, 5 live calls: Cole Atkinson Shopify → Lightspeed Commerce with a `job_change` nudge from his own profile snippet; Leonice unchanged plus 2 checked receipts. A rerun was fully cached (0 calls).
**Broke / learned:** the hooks model cited 3 of Cole's other LinkedIn posts it only saw as links inside a snippet; the page check dropped all 3. His farewell post ("Thank you, Shopify… over the past decade") isn't a `departureIn` phrasing, so the job change came from the profile's "(Current)" role instead.

---

## Sun Dec 6 — Mars + Claude: chain quality, no invented deeds and relations from the quote (D38, D50 follow-ups)
**Did:** fixed the two quality problems the live go-deeper run showed. (1) `inventedDeeds` joins the BLOCKING `invented_fact`: "Kenny wrote about your Shopify Foundations role" (and "I've commented on your posts", "we met at…", "He's written about…" after A's name in a forward) is flagged unless A's own words use that verb, and `repairMessages` drops the sentence; the writing prompt and the chain's note to D say so. (2) The orbit prompt defines hosted / collaborated / worked_with by what the quote says; `groundRelation` stores a hosted / guest_of quote with no hosting word, or a collaborated / worked_with quote with no making-together word, as `other` at 0.6 × confidence (≤ 0.3). No new `Relation`: `other` already reads "is publicly linked to".
**Numbers:** 0 live calls. 1121 tests (1 timing test, `replay.test.ts` "Find my path mid-replay", failed once at load average ~60 and passes alone twice); eval PASS.
**Broke / learned:** the real "Every week, Nathan Bush …" quote wasn't in the local cache, so its test uses the DEVLOG wording. A quote that names "podcast" or "episode" still passes as hosted by design; the prompt is the guard there.

---

## Sun Dec 6 — Mars + Claude: the Save extension (08 §4)
**Did:** a Manifest V3 extension in `extension/`: Save popup (toolbar or Alt+Shift+S) reads the open tab once with `activeTab`, shows what it found and the exact JSON it will send, and posts one record to `/api/crm/save` on Save; a Scout side panel streams `/api/crm/scout` as a live log; Options for the base URL, the owner link and Forget everything. Built with the repo's own esbuild (`pnpm ext:build`), no new dependencies.
**Numbers:** 4 permissions (`activeTab`, `storage`, `sidePanel`, `scripting`), host access to the StanLead origin only. 15 extension tests on LinkedIn-, Instagram- and personal-site-shaped fixtures. Bundle ~26 KB.
**Broke / learned:** a content script injected from a file can't return a value, so it parks the read on a global in the extension's isolated world and a second `executeScript` picks it up.
📸 Alt+Shift+S on a creator's site → popup filled in → "Saved · N in your network".

---

## Sun Dec 6 — Mars + Claude: People tab in /dev/lab (personal CRM)
**Did:** `/dev/lab#people` shows the CRM (08 § 9 step 4) against `/api/crm/*`: owner key (the form's first link, #119), summary strip, nudges, people table with closeness, want-to-meet, evidence and in-page Forget, an Add person form, Scout's SSE as a live log with Stop, and Seed from this run (taps keep their closeness, targets become want-to-meet). A 404 shows "CRM API not available yet". Pure helpers in `app/dev/lab/crm.ts`.

---

## Sun Dec 6 — Mars + Claude: up to three hops, on demand (D50)
**Did:** chains A → B → C → D in `findPaths` (B tapped; B–C and C–D verified edges or checked shared orgs), scored with a 0.6 hop penalty; `POST /api/run/:id/deeper`, a 30 s on-demand pass (beam around each target's strongest ring-1 people, plus `"{B}" "{C}"` searches from A's people) through the unchanged extraction; ring-2 people stream as `person.near` with `via` and `depth: 2`; chain messages (ask B for C, B's note to C, C's note to D, opener) with a blocking `b_knows_d` lint; Text StanLead's "Reply 'deeper'"; CLI `--deeper`.
**Numbers:** Kenny's goal, cache-warm replay + live pass: 24 searches, 7 ring-2 people (Victoria Beal, Nathan Bush via Gavin Ballard; Melissa Perri, Tom Occhino, Tobi Lütke, Fatima Yusuf, Glen Coates via Vanessa Lee), 30.0 s (partial). The 12 searches from Nicolas (`"Nicolas Grasset" "Shopify"` and 11 `"Nicolas Grasset" "{C}"`) found no checked Nicolas–C link, so the best path stayed 0.10 (company). A simulated tap on Victoria Beal gave You → Victoria → Gavin → Paul at 0.25 (0.6 × min(0.7, 0.95, 0.95) × 0.6), first above both 0.10 / 0.08 company paths. 1115 tests.
**Broke / learned:** the pass is only as good as the extraction: "Every week, Nathan Bush from E Suite … will share the news" passed as Gavin Ballard hosting Nathan; a Japanese town-hall recap made Fatima Yusuf and Glen Coates "collaborated" with Vanessa Lee. C's note to D said Kenny "wrote about your Shopify Foundations role", which he didn't: the invented-claims lint doesn't cover that phrasing yet.

---

## Sun Dec 6 — Mars + Claude: short quotes widened to the page's sentence
**Did:** a model quote under 20 characters is widened in code to the shortest run of whole page sentences that contains it and names both people in full (`widenQuote`, `lib/verify.ts`, ≤ 320 chars), then checked by the unchanged `acceptEdge` / `orgEvidenceOk`. No run, same `quote_too_short` rejection as before. Linked runs never cross a line break, so a roster can't become a link. Accepted edges carry `quoteWidened: true`. The orbit prompt asks for the whole sentence, at least 8 words.
**Numbers:** run r_c8761d1d3fe9 (MrBeast video goal), 9 of 12 rejections `quote_too_short`. Replayed offline against the cached LinkedIn snippet: 9 of 9 recover as org-ring entries, each widened quote naming Kyle Rohrmann and the person (e.g. "Sinan Deriş Kyle Rohrmann", "Kyle Rohrmann Casey Redmon"). Longest: 117 chars (Mike Williams).
**Broke / learned:** all nine were bare names off a "BEAST TEAM" roster, one name per line. Those same runs would pass `acceptEdge` as links, which is why linked widening stays inside one line.

---

## Sun Dec 6, 4:20 AM — Mars + Claude: judge panel on the Kenny run (school places, card proof, isCreator)
**Did:** three fixes from the judges' read of run r_dbbaeb5f713f and card zcbf-LQGr0, no live calls. A school now matches any checked place of a target's whose quote names it, through a small alias table (Waterloo, UofT, McGill, UBC, Western; D39 follow-up 2), and step 1 keeps A's school from A's own words as a labelled place. The card's proof on a company path now carries the org evidence ("Nicolas works at Shopify (Paul Nuschke's post)") and A's own Devpost places (BorderHacks 2021 win); it was empty. `isCreator` is code's call: a store or content-platform handle plus audience words (D45 follow-up).
**Numbers:** on the real card inputs proof goes 0 → 3 items. 1054 tests, eval offline 0 blocking failures.
**Broke / learned:** Leonice's "Waterloo" is the Working Centre in Waterloo, a city reference, and the run's orbit model never proposed that sentence as a place, so this run still shares nothing until the orbit prompt proposes it. The 3-targets "reads 10+ pages" test is timing-flaky on main too.

---

## Sun Dec 6 — Mars + Claude: why a link was thrown out
**Did:** every rejection now carries `detail`, a plain-English reason from `explainReject` in `lib/verify.ts` (pure, no model calls, at most ~20 words), filled in by `reject()`. Text Bridge results add "I threw out N links I couldn't prove, e.g. {detail}." when there are rejections. HonestyCounter needs one line from Tim: `r.detail ?? REASON[r.reason]`.
**Numbers:** run r_dbbaeb5f713f's one rejection, re-explained from the cached transcript page: "the page spells the name 'Paul Nushka', not Nuschke; we don't guess".
**Broke / learned:** the rule was right to drop it: a transcript's spelling is a guess, and the edit-distance match is only ever used to explain, never to accept.

---

## Sun Dec 6, 3:30 AM — Mars + Claude: first real recognition test (#2)
**Did:** a real teammate (Waterloo CS/BBA) ran his own goal, "Get a 20-minute chat with a product manager at Shopify about breaking into PM", with only his GitHub link. Run r_dbbaeb5f713f: 3 Shopify PM targets in 25 s (Cole Atkinson 0.85, Leonice Cheung 0.75, Paul Nuschke 0.60), 10 people around them, 58 pages read, 7 links verified, 1 rejected.
**Result:** he recognised people in the orbit. First real evidence that recognition works; issue #2 was never run before tonight.
**Broke / learned:** the first attempt found nothing because search failed over to a fallback with no key (fixed: f9c8f11). Cole's own post says he's joining Lightspeed Golf, so the step-6 refit should flag him as stale when paths are ranked.

---

## Sun Dec 6 — Mars + Claude: Bridge is now StanLead
**Did:** renamed the product to StanLead everywhere a user, judge or new developer sees it: metadata and OG images, the wordmark, card titles, the lab and fake phone, Text StanLead, scripts, eval headings, README, current docs and demo material. Kept the role word "bridge" (B on a path, `bridge_token`, the bridge view) and storage/deploy identifiers (`bridge.db`, `x-bridge-team`, the `bridge.profile` localStorage key, `__bridge*` globals). Pitch receipt reworded: the Nicolas post is one Paul shared (original author Eytan Seidman), not his own.
**Broke / learned:** nothing that holds data was renamed; older entries below still say Bridge.

---

## Sun Dec 6 — Mars + Claude: hooks by goal, Your voice from the card (D38 sixth follow-up)
**Did:** fixed the judge panel's message findings on the demo run (r_dbbaeb5f713f). Hooks for the opener are ranked by relevance to the goal, then recency, and an opener hook over 24 months old never leads while a newer one exists; a checked quote on D's own LinkedIn post is now a hook (Paul's careers and internships post wasn't one). Your voice opens "Leonice," and drops the sign-off when the card has none; `voiceStrength: "weak"` on two short samples. Step 7 skips stale targets while a fresh one exists. New lint `ask_to_ask` (with `realAsk`) and `hook_lead`.
**Numbers:** 8 live strong calls (Leonice and Paul, Your voice and Generic, one regeneration each). Paul's opener: Flow API bump → his Shopify Foundations post (Oct 2025, from the careers URL), with the real ask. Leonice: still the 2018 workshop, now told as history, because none of her three hooks is within 24 months and it's the only one that touches the goal.
**Broke / learned:** the post the judges wanted was in the snapshot only as places and org evidence, never in `snap.hooks`, so ranking alone couldn't reach it. Paul's own post url also carried a quote in someone else's words ("I sat down with Paul Nuschke…"), so a quote that names D is not D's hook. The Results screen only lazily writes paths 4–5, so a stale path in the top 3 stays empty until `app/page.tsx` also requests it.

---

---

## Sun Dec 6 — Mars + Claude: the target's own post naming a teammate (D42 follow-up 2)
**Did:** an org-ring quote on the target's own page, in their own voice, naming the colleague ("I work with X", "my teammate X") is now also a `worked_with` edge with `authorMatch` (`teammateOnOwnPage`, same `acceptEdge` + D42 author check), so the pair is a direct path. Pages that say "Reshared from" / "Reposted from" get no author match at all (`ownVoice`).
**Numbers:** offline replay of run r_dbbaeb5f713f (no LLM): You → Nicolas Grasset → Paul Nuschke stays company, link 0.12, score 0.072, old and new. The quote passes D42 by itself (Paul's byline, "how we enable", Nicolas named in it); with Paul's own voice it would be direct, link 0.8, score 0.42.
**Broke / learned:** the post was Paul's reshare of Eytan Seidman's hiring post ("Reshared from Eytan Seidman:" at the end of the snippet); the "I'm now leading … Work with Nicolas" voice is Eytan's, so turning it into a Paul ↔ Nicolas edge would have been an invented link. The reshare guard is what keeps it org-only.

---

## Sun Dec 6 — Tim + Claude: halftone theme, answers as an NPC talk scene (D34)
**Did:** Hard UI pivot. Every question is now asked by a toon guide in a full-screen talk scene ported from Tim's own NPC dialogue: halftone shout words in hopping dots, a boiling speech bubble that types its line, quick replies plus free text, earlier answers as reply bubbles you can click to edit. Covers the input (goal, name, about, links), "Do you know them?" (pick + optional voice/text note), "Know anyone at {org}?" and the Path Card vouch. Back/Next, Enter, Alt+←/→; editing an earlier answer returns you to where you were with later answers kept. The rest of the app (orbit, results, no-path, Path Card, boosters) restyled in paper, cream and ink with halftone shadows, and the guide gives a one-line hint on the orbit and results screens.
**Numbers:** 435 → 448 tests (dialogue reducer, limits, free-text parsers); offline eval PASS; typecheck and build clean. Drove it in headless Chrome over CDP on a production build at 1440 × 900 and 375 × 812 (mock, stored run, `/c/demo`): vouch POST 200, stored run hydrates. GIF: 57 frames, 1 MB.
**Broke / learned:** A hidden browser pane throttles rAF, so GSAP tweens stall mid-way and screenshots look washed out; headless Chrome over CDP captures them properly. A dotted halftone shadow behind a card needs an L-shaped `clip-path` on a `::before`, or the dots show through a translucent card. "Ahead" answers at 70% opacity fell under AA, so they get a dashed border instead. On phones the results bubble was squeezed until it got a flex basis.
📸 `dev/docs/images/halftone/dialogue-back-and-forth.gif`, `desktop-input.jpg`, `mobile-know.jpg`
## Sun Dec 6 — Mars + Claude: a vouch texts back
**Did:** when B vouches Intro or Mention me on a Path Card, Bridge texts the Text Bridge user whose run owns the card: "{B} just vouched for you ({level}). Send {D} this: {target link}", plus "{B} offered to introduce you; they'll reach out to {D}." for Intro. `textVouch()` in `lib/messaging/conversation.ts` (called at the end of `vouch()`), `vouchText()` in `text.ts`, `handlesForRun()` in `db.ts` (the run, its source and their replays) and an index on `conversations(run_id)`. Once per card per level; web runs, Advice only and Not now send nothing; a failed send is logged and the vouch still succeeds. Spec: 04 § Text Bridge states. Pitch: the 1:55 beat buzzes the presenter's phone when the run came from Text Bridge.
**Numbers:** 8 new tests in `lib/messaging/vouchText.test.ts` on the sim transport (text run, web run, replay of a text run, conversation on a replay, transport error, duplicates and flips, advice/not now).
**Broke / learned:** the "once" set is per process; the stored vouch level also blocks a repeat of the same level, so a restart can at most re-text a level after a flip.
## Sun Dec 6 — Mars + Claude: npm to pnpm
**Did:** `pnpm import` from package-lock.json (same resolved versions), package-lock.json deleted, `packageManager: pnpm@10.34.9`, `engines.node` now `>=22`. pnpm 10 skips install scripts unless allowed, so `pnpm.onlyBuiltDependencies` lists better-sqlite3 and esbuild (the only two it flagged). No phantom deps, no `.npmrc`. Dockerfile uses `corepack enable` + `pnpm install --frozen-lockfile` and copies corepack's pnpm into the node user's HOME so `as-app pnpm run doctor` works in the Railway shell. Docs and script comments use pnpm commands. `scripts/cli-shared.ts` skips a leading `--`.
**Numbers:** 1041 tests pass (76 files); `pnpm eval --no-report` 0 blocking failures; `pnpm smoke` PASS locally; image builds and goes healthy with `PORT=8080`.
**Broke / learned:** `pnpm doctor` is a pnpm built-in, so ours is `pnpm run doctor`. `pnpm run x -- --flag` passes the `--` through to the script (cli and warm skip it; doctor, eval and smoke don't, so the docs drop the `--`). After pulling: delete node_modules, then `corepack enable && pnpm install`.

## Sun Dec 6 — Mars + Claude: flake sweep and three runs at once
**Did:** ran the full suite 6 times with 4 `yes` hogs on a 12-core Mac. One flake: `lib/cards.test.ts` "on the fake world: a replay with the same taps gets the live run's card and its vouch" failed 1/6 with `Test timed out in 5000ms` (it ran 5.3 s). Nothing asserted wrong; whole fake runs take 2–3 s because `llm()` really sleeps its 0.5 s + 1.5 s backoff, and 9 more pipeline tests peaked at 4.0–5.0 s. Fix: `testTimeout: 20_000` in `vitest.config.mts` (a hang guard, not a timing assertion). The replay "Find my path mid-replay…" bound (4.0 s) held 6/6; its phase 2 took 1.7–2.5 s under load. New `lib/concurrency.test.ts`: three runs at once (web demo plus two judges, different goals) on renamed copies of the fake world (`lib/testing/variantWorld.ts`), with a podcast producer added so each run merges two people. `fakeNet`'s latency function now also gets the request body, to tell a fast model from a strong one.
**Numbers:** after: 6/6 green under the same load. Three runs at once: the two nobody stopped end exactly as they do alone (people, edges, targets, stats, near/merged/place counts), all 8 steps inside their timeouts, none partial; the run stopped by Find my path after its first target ranks what it had and the others' research signals never abort; memory rows land under each owner (3 + 3 + 0); each `people.merged` names only its own run's people; each SSE stream equals its run's events up to `research.done`. Pool timing (fake search 1.2 s, page 0.9 s, fast 2.5 s, strong 7 s): alone 34.8 s to research.done, 56.4 s to completed; the third of three adds +9.4 s / +20.9 s (messages 21.1 of 30 s); five at once break runs 4–5 (partial targets and rank, no messages). With `llmStrong` 6: +6.1 s / +10.7 s for three, five stay whole. Table and demo-day advice in 07 § Concurrency.
**Broke / learned:** no concurrency bug in registry, runner, limits or search: all per-run state is on the handle or in WeakMaps keyed by it, and the breaker and pools are the only shared state, by design. A single run already fills the strong pool (3 of 3) and the search pool (5 of 5), so the strong pool is what a second and third run wait on. The first variant world leaked: a lead query with no renamed word ("Creator Week 2025 panel speakers") reached the base world's page, and step 4 dropped it as `skip:other-person`, so the test now also checks every page a run reads is its own. `llm()` starts its call timer before the pool wait (search and pages start theirs inside), so a long queue eats the call's 20 s / 40 s; not reached with five runs, left in `lib/llm.ts`.

---

## Sun Dec 6 — Mars + Claude: stale targets in the past tense, B at B's own org (D38 fifth follow-up)
**Did:** fixed live round six run A's message findings. `messagesInput` and `whyInput` carry `Target.stale`; new lint rules with code repairs: `stale_present`, `b_org`, `closeness`, `voice`, and `hook_kind` for reaction hooks ("Liking …"); A's pronoun only from A's own words (`aOwn`); the subject line is repaired too; plan dates get their year (`datePlan`, `planIssues`). Eval: `checkMessageRoundSix`, `checkWhyStale`.
**Numbers:** offline on the run A snapshot, the stored Dina set raises `stale_present` x2, `closeness`, `pronoun`, `voice`, `hook_kind`; after `repairMessages` none remain (only the old `untied_point`). Live, 6 calls (1 why, 4 messages at most, 1 plan): the Dina why and the ask to Arina now say "where Dina Lipton used to work", the forward has no pronoun, no reaction point; the Megan plan dated all 3 steps with the year.
**Broke / learned:** "she's looking" passed the pronoun lint because the model's own ABOUT A ("She also runs…") counted as a source for A. Repairing it as "Erin is looking for Erin's first deal" read badly, so a possessive after a pronoun-turned-name in the same sentence becomes "their". Still open: an opener's "…, and would a creator brief be the place to start?" is a second ask that `doubleAsk` misses (its subject is not you/I/we/that/it/this).

---

## Sun Dec 6 — Mars + Claude: known names, same answer cold and warm (D49 follow-up)
**Did:** fixed live round six's regression (cold tapped Arina Hemati with 2 paths, warm on the same cache found her near no target). Known-name searches fill fixed slots; when the last returns, `matchKnown` checks every target against every title and snippet in search order, outside the page cap, then the pages are read in that order. Garbled Exa titles are not org proof; the person's own LinkedIn profile ("### Role - Org (Current)") gives their real org and closes other orgs' rings to them. A name with no public link is tapped on A's word with their own org and no edge; the feed says "Checked {name} against {n} targets: no public link found".
**Numbers:** offline on the A/B cache, `matchKnown` gives no target and Arina's profile as Founder & Creative Director at Barclay Media. Live goal c `--know "Arina Hemati:3"`: cold 75.1 s (phase 1 67.8 s), warm 71.4 s (phase 1 62.8 s); both tapped Arina with the same evidence (Barclay Media, her profile), 0 paths each. 921 → 927 tests (shuffled-arrival fake world: same taps, evidence and paths in 5 orders).
**Broke / learned:** the cause was an `await` before pushing the org query's results, which let the name query's pages take the cap in a warm run. The cold match was a false link anyway: "you're at Province Apothecary" came from a title Exa stitched from several pages. The "warm" run here wasn't fully warm: the cold run's profile call hit its 8 s step timeout (a null is never cached), so the warm run re-ran the profile and got other targets.

---

## Sun Dec 6 — Mars + Claude: security pass before the public demo
**Did:** SSRF guard on every page read and every redirect hop (scheme, internal names, private / loopback / link-local / metadata addresses, and DNS answers in those ranges). Per-IP token-bucket rate limits on run, paths, taps, messages, know-name, mutuals, cards and the sms sim (`RATE_LIMIT_PER_MIN`, 429 with a clear message), a per-IP cap on open SSE streams, 413 body caps, a team bypass (`RATE_LIMIT_ALLOW_IPS`, `x-bridge-team: TEAM_SECRET`). Pinning a demo label needs the team in production; `/api/demo/:label` no longer returns the run id. Webhook body capped at 256 KB. Security headers in `next.config.ts` (nosniff, frame-ancestors self, no referrer on the card page so `?k=` stays put). Verified: card tokens are 128 bits and constant-time, audio file names come from the card id only, the webhook compares its secret in constant time and dedupes, mock and dev routes 404 without `ALLOW_MOCK`, no keys or `NEXT_PUBLIC_` secrets in the repo, error logs print messages, never keys.
**Numbers:** 921 → 994 tests (security.test.ts: SSRF ranges, redirects to private hosts, DNS, limiter, stream cap, token compare, webhook cap, pin gate). Offline eval PASS.
**Broke / learned:** the first IPv4 range check used `<<` and went negative above 127.x, so 169.254 / 172.16 / 192.168 passed; the test table caught it. Left as issues: the run id is the only owner credential and sits in the URL (#118), web memory keys are claims (#119), DNS rebinding and chunked bodies (#120).

---

## Sun Dec 6 — Mars + Claude: names, not titles (D43 fourth follow-up)
**Did:** live round 6's people finding. A job title used as a name ("Marketing Manager at Province Apothecary") is never a person: `normName` gives `""` so every step's `hasFullName` drops it, and orbit extraction logs `skip:not-a-name`. Two people on one profile url (`profileKey`, any LinkedIn host) are one when the slug is one of theirs (`sameProfile`), and the better name wins. `splitName` turns "(rudy)" into an alias, drops pronouns and short credentials after a comma ("Chn, Rhnp"), and title-cases lowercase names.
**Numbers:** replaying `finalPass` over run A's snapshot merges `marketing-manager-at-province-apothecary` into `claire-davidson` (index 26 → 25; `exactCounts.people` stays 8, the title id was never in an orbit). Unit tests with the live strings, `exactCounts.people` asserted (2 → 1 on the merged pair). 921 → 932 tests.
**Broke / learned:** the first cut matched a shared profile url on a shared first name, and "Michelle Obama" on Michelle Massunken's post merged into her (an existing test caught it): a nickname now needs the owner's last name and first initial. Profile urls on people are also pages where they were *quoted* (Rachel Kimel sits on Deena DelZotto's profile url), so a shared url alone is never enough: the slug must be one of theirs.

---

## Sun Dec 6 — Mars + Claude: boring deploy
**Did:** two-stage Dockerfile (compilers only in the build stage; the run stage keeps tsx so doctor, warm and `--pin` run in the Railway shell), an `as-app` wrapper that chowns the root-mounted `/data` volume and drops to the `node` user, `HEALTHCHECK` on `/api/health`, and `PORT` honoured with `exec` so SIGTERM reaches Next. `railway.json` loses its `startCommand` (it would have bypassed the `CMD`), restart policy `ALWAYS`, health timeout 120 s. `/api/health` adds `uptime` and answers 503 when the database won't open. `npm run smoke -- <url>`: health, `/`, 5 s of the mock stream, exit 1 on failure. Runbook in `dev/docs/DEPLOY.md` (env table, shell, rollback, the 4:30 plan).
**Numbers:** `npm run build` clean apart from the root `metadataBase` warning. Image smoke with a root-owned volume and `PORT=8080`: server runs as uid 1000, the root-owned file on the volume re-owned, health `healthy`, smoke 3/3, `docker stop` 0.2 s; with `ALLOW_MOCK` unset smoke exits 1 on the stream check.
**Broke / learned:** Railway mounts volumes root-owned, so a plain `USER node` image can't write `/data` (Railway's documented fix, `RAILWAY_RUN_UID=0`, just runs everything as root). A root shell creating `bridge.db-wal` would also lock the server out; hence `as-app` for shell commands. better-sqlite3 13 needs Node 22 while `engines` still says `>=20`.

---

## Sun Dec 6 — Mars + Claude: backend lab at /dev/lab
**Did:** a dev-only page (ALLOW_MOCK=1) to exercise the backend end to end without the real UI: run form (goal, links, name, about, known names, Live), raw event feed (debug behind a toggle), targets with each orbit's receipts and Know well / Know a bit / Untap, stats, rejected, places, known names from the snapshot, then paths, both message styles, talking points, lint notes, the earn-a-link plan and Create Path Card with the card JSON. It runs on the real client reducer (`app/state.ts`) and `lib/client/api.ts`, plus `GET /api/run/:id` every 4 s while streaming. `?mock=1&go=1` plays the fixture.
**Broke / learned:** the real client's `startRun` has no `knows`, so the lab posts `/api/run` through `streamEvents` with the same body plus `knows`. Headless `--screenshot` / `--dump-dom` fire before React hydrates; a CDP script that waits works.

---

## Sun Dec 6 — Mars + Claude: one ask, links as the evidence tells them (D38 fourth follow-up)
**Did:** fixed live round five's message findings. New lint rules with code repairs: `double_ask` (cut at ", and would you…" / "in return"), `overstated_link` (no collaboration / working relationship the edge, D's own hook or A's note doesn't state; the clause or point goes), `stale_recent` ("recently" only within 90 days), `hook_kind` (no job-ad opener), `sign_off` (A's name added), `b_third_person` (B's name in B's forward becomes "me"), `parens`; `hook_year` from 6 months. The prompt gets each link's `says` sentence and a LINKS line, RECENT / JOB AD / TAGGED hook marks, and `newestHook` skips job ads and tags. The plan prompt dates old sources with their year and makes every step act toward the target. The why ends in one of three phrasings or not at all, and says "large organisation" only for a big-named weakOrg org.
**Numbers:** offline, the recorded a2/b2/c2/d2 sets now raise 2 `double_ask`, 3 `overstated_link`, 1 `stale_recent`, 1 `hook_kind`, 2 `sign_off`, 1 `b_third_person`; `repairMessages` clears all but `hook_kind` (regeneration only). Live, 7 strong calls (c2 Maggie and Sherlyn, d2 Jüri, one why call): all three sets lint clean, Maggie opens on the Dec 2025 brand trip with its year instead of the job ad, no "recently", "collaboration" or "working relationship", one ask each. Tests 861 → 875.
**Broke / learned:** the first why try set no ending on company paths but still sent `weakest`, and the model wrote "The weak spot is…" on all three; sending no label with `"ending":"none"` fixed it. The model found a new double-ask tail ("…, and would that be useful to look at?"), now caught. d2's "working relationship" came with a closeness-3 tap, so closeness alone doesn't license work words between A and B.

---

## Sun Dec 6 — Mars + Claude: ask who they know (D49)
**Did:** `RunRequest.knows` (≤ 10 names, optional closeness and note). Step 4 searches each name against every target first (`"{name}" "{org}"`, `"{name}" "{target}"`, the headline company), priority 110, "Checking {name}, who you said you know"; pages go through the normal extraction and `acceptEdge`, and the org query also gets the "Know anyone at {org}?" proof. The runner taps a matching person through `applyKnow` as they arrive (any search), so paths can go through them and memory keeps them. Unfound names go to `snap.knowsUnmatched` with "Couldn't find {name} near any target (yet)". Text Bridge asks "Anyone you already know in this world? Send names, or 'skip'." after a new profile. `--know` fills `knows`.
**Numbers:** live goal c with `--know "Arina Hemati:3"`, cold: the first orbit query was Arina's, she was in Dina Lipton's org ring and tapped 3.6 s into the orbit step, 2 company paths both through her (0.28, 0.25), 71 s total. Warm: full replay of both phases in 23 s. 877 → 889 tests; offline eval PASS.
**Broke / learned:** a step can't import the runner (runner → steps → step 4 is a load-order cycle), so the tap lives in the runner as an event watcher, like memory's, and step 4 loads the booster proof lazily. `ConvState` is fixed in `lib/db.ts`, so the knows question is "profile with a profile saved".

---

## Sun Dec 6 — Mars + Claude: the creator's audience is a preference; late hooks get a refit (D44 follow-up 2, D47 follow-up)
**Did:** fixed live round 5 defects 2 and 4. The spec puts A's audience in a new `spec.prefer` (soft signals the fit prompt reads as +0.1 to +0.2, never a cap) and never in `mustHave`; `cleanSpec` moves any must-have sharing a word with A's audience or offer titles (minus goal and location words) into `prefer`. Step 8 re-checks its earn-a-link pick with step 6's refit when the pick's hooks arrive only in step 8, and moves to a target that still fits on a "no".
**Numbers:** 1 live strong call on Erin's stored c' inputs: before `mustHave: ["customers include women founders and entrepreneurs", "indie skincare brand"]`, after `mustHave: []`, `prefer` holds the audience line. 861 → 874 tests; offline eval PASS.
**Broke / learned:** the fit bonus needs one line in `3-targets.ts` (`prefer: spec.prefer` in `fitPrompt.build`), outside this change. Step 6's refit memo is private, so step 8 may ask once more for a target step 6 already cleared.

---

## Sun Dec 6 — Mars + Claude: a target is one id everywhere (D43 follow-up 3)
**Did:** fixed live round 5 defect 1. Co-host targets named in each other's orbit resolve to the target (`sameBrand`: "The MindSpa Podcast" = "MindSpa Mental Health Centre" for a seed), and a stored copy folds in at `finalPass`; a 3+-word full name is a tie by itself (Romeo Martin Rosales); an org's initials match the org ("OICR" = "Ontario Institute for Cancer Research", Jüri Reimand); a first-person quote on a seed's own page with the seed's first name and an unspoken surname is the seed ("Michelle Antwi" was Michelle Massunken).
**Numbers:** `finalPass` over the stored round-5 snapshots: a1 `people` 11 → 10, a2 13 → 12 (Romeo), d1/d2 one Reimand candidate instead of two; b, c, c' unchanged. 861 → 866 tests; offline eval PASS. No live runs.
**Broke / learned:** "two seeds never merge" was not the cause: the target copy was minted because `sameOrg` rejected two spellings of the brand, and the seed rule used `sameOrg`. Diacritics were already folded; Reimand's two ids came from an acronym. The SMS run's DB wasn't kept, so its cases are unit tests with the live names.

---

## Sun Dec 6 — Mars + Claude: a goal plus one link is enough (D48)
**Did:** `ProfileSchema.name` is optional (a name or a link, "Give a name or a link"). Step 1 reads A's name from page titles in code (Stan, Linktree/Beacons, Instagram/TikTok/YouTube profiles, a personal site whose host has the name), else from the profile call's new optional `name`, kept only if it is on one of A's pages; it replaces "You" in the profile and A's person and the feed says "Reading your page… you're Erin Treloar". Text Bridge takes a bare "stan.store/erintreloar"; the CLI's `--name` is optional with `--link`. "You" never reaches a message (`aName: ""`, two-line lint guard).
**Numbers:** live, 3 pages, 0 model calls: stan.store/erintreloar → Erin Treloar, linktr.ee/selenagomez → Selena Gomez, paulgraham.com → Paul Graham. 861 → 877 tests; offline eval PASS.
**Broke / learned:** Linktree titles aren't "Name | Linktree": they read "Selena Gomez Songs, Instagram & Twitter Links | Linktree", so the name is the leading run of name words before the comma. With an empty aName the lint's invented-claim regex got an empty alternative and flagged "Maya saw…" as A's claim.

---

## Sun Dec 6 — Mars + Claude: messages invent nothing A did (D38 third follow-up)
**Did:** fixed live round four's message findings. A hook is what D did, never what A consumed: "I watched / read / keep thinking about / have been following…", "Kay also read…", "…stuck with me" and A–B history ("recent conversations", "existing connection") are `invented_fact` unless A's own words say so. `pronoun` and `invented_fact` now block: one regeneration, then `repairMessages` rewrites in code (keeps "You were named…" from "I saw that you were named…", else drops the sentence; "since he leads" → "since David leads"). Easy outs, forward endings and the note offer come from pools by hash(pathId + field); every opener ask is a question and "if it fits" is banned; toB and toD always greet by name with at most one "!"; old hooks carry their year; unsourced withD points are dropped, never padded. Why prompt gets the pronoun rule and `whyPronoun` is exported (step 6 needs a one-line call).
**Numbers:** 7 live strong calls on the b2 and c2 inputs (from the stored snapshots). Before: 3 of 4 sets broke a now-blocking or courtesy rule (I watched, I keep thinking + Kay also read, I saw your post + no greeting). After: 4 of 4 lint clean. The deterministic pass alone on the stored a2/b2/c2/d2 sets fixes every pronoun, invented claim, missing greeting and "in August" (→ "in August 2025"). 792 → 807 tests; offline eval PASS.
**Broke / learned:** allowing evidence urls on talking points broke the blocking eval rule "talking-point links are hooks" (and the card check), so evidence-based points keep url null instead. A sentence splitter that broke "Anthony L. Wolf" at the initial dropped half a sentence; the lint's splitter now skips initials and month abbreviations.

---

## Sun Dec 6 — Mars + Claude: edges point the right way, mirrors count once (D43 follow-up 2)
**Did:** fixed live round 4 defects 3, 4, 7 and 8. `hostOf` reads who hosts from the quote and the orbit prompt now returns a `direction` for directional relations, used when the quote doesn't say; the same quote for the same pair on a mirror host is one edge with `alsoAt`; a receipt quote that doesn't name the other person (or was cut mid-word) gets a `displayQuote` with the page's sentence naming both; honorifics and credentials leave names and ids (`Person.honorific` keeps "Dr.").
**Numbers:** the 8 live hosted quotes: 6 stored backwards → all 8 right (unit tests, both argument orders). c2's 4 edges for 3 pairs → `edgesVerified` 3. The Hoffman – Bratman receipt: 68 characters cut mid-word → the 259-character sentence naming both. `dr-michael-hoffman` → `michael-hoffman`, `selin-jessa-phd` → `selin-jessa`. 792 → 813 tests; offline eval PASS. No live runs, no model calls.
**Broke / learned:** the eval's `checkEdges` re-derives a D42 author only for `from`, so an author-matched edge with the guest as author fails there once it points host → guest (already true for guest_of flips); `checkAuthorMatches` tries both ends and `checkEdges` should too. The UI should show `displayQuote ?? evidenceQuote` (Tim).

---

---

## Sun Dec 6 — Mars + Claude: whose store it is, audience fallback, Text Bridge keeps the profile
**Did:** step 1 checks a Stan Store is A's before using it (`storeOwner`: title name, or the handle in A's about or other links, or spelled from A's name); someone else's store gives nothing, with a `profile:not-own` debug event and a feed line. The profile prompt asks for `audience` as required, and code derives one from the offer titles when it is empty (`audienceSource`). Text Bridge: a goal texted after a result starts the next run on the saved profile ("New goal: … Using your saved profile. Reply 'profile' to change it."), "new" keeps the profile, "profile" changes it; the list says "hosted Oyéta" / "was hosted by Oyéta" from the edge's direction. Doctor warns when `PORT` and a localhost `PUBLIC_BASE_URL` disagree. D44 follow-up.
**Numbers:** live, `stan.store/erintreloar`: as Erin Treloar 3 offers, `@erintreloar`, 4 samples, model audience "Founders ready to step into more visibility, voice, and impact."; as Kay Brooks 0 handles, 0 offers, 0 samples, no model call. 1 llm call, 1 page.
**Broke / learned:** the Path Card's `storeUrl` still comes from `snap.profile.links` (`lib/cards.ts`, not touched here), so a wrong store link the user typed can still be the store button.

---

## Sun Dec 6 — Mars + Claude: targets re-checked against their latest posts (D47)
**Did:** step 6 now asks one fast call whether each target's own hooks contradict their fit (left the org, stopped serving the segment, changed role). A "no" marks `Target.stale` (kept, shown as "may no longer fit"), caps fit at 0.3 for ranking, puts its paths below every path to a target that still fits, and step 8 earns a link to the next target instead. The fit prompt also caps an outdated source (over 3 years, or "left the org") at 0.5 in code.
**Numbers:** 802 tests pass (refit prompt 2, fit 3, rank 2, fallback 3, eval check); offline eval PASS. Live spot check, 1 call: Rhami (stopped SaaS) → stale `stopped_segment`, Claire (moved on from Province Apothecary) → stale `left_org`, neutral hook → still fits.
**Broke / learned:** the refit runs only on targets whose hooks are already in `snap.hooks` (prefetched in phase 1); a target with no hooks yet is never marked stale.

---

---

## Sun Dec 6 — Mars + Claude: target orgs from LinkedIn titles and known orgs
**Did:** `parseLinkedInTitle` reads "Role, Org" (not a credential, place or job area after the comma) and "Org Role" when the leading words are a spec org (`knownOrgs`). Step 3 passes the spec's orgs, and a mention still without an org takes a known org named in its headline, snippet headline, role or quote (`targets:org-from-text` debug).
**Numbers:** goal c live, cold then warm: `target_no_org` 6 → 2 rejections per run (round 4 had 34/78 across goals). Maggie Rummel (cocokind) is now target 1, fit 0.82; Karren Nguyen (Naturium) is a scored candidate. Targets: Rummel @ cocokind, Desiree Verdejo @ Hyper Skin, Jessica Lafleur @ Stark Skincare (was: Claire Davidson, an ex-employee, at Province Apothecary). 790 → 798 tests.
**Broke / learned:** Exa's LinkedIn titles have no "| LinkedIn" suffix and the snippet starts with "# Name / headline / location", so the snippet's first block is a second headline worth reading. Goal d's Haibe-Kains and Selin Jessa are covered by unit tests on their live text, not re-run.
## Sun Dec 6 — Mars + Claude: why lint wired in, booster edges deduped
**Did:** step 6 now runs `jargonIn` and `whyInverted` on every why; a failing path gets one regeneration naming the problem and the right `says` sentence, else the template, with a `why.lint` debug event. Booster edges (connections import, mutuals screenshot) go through `storeBoostEdge` (id or `edgeKey`, update in place, id kept), so a re-upload can't store a link twice.
**Numbers:** 786 → 790 tests (2 rank, 2 boosters); offline eval PASS. No live runs.

## Sun Dec 6 — Mars + Claude: messages tell the truth (D38 second follow-up)
**Did:** fixed the round-three message findings. No invented facts about the user (prompt rules plus `pronoun` and `invented_fact` lint); hooks over 18 months old are labelled OLD (history only) in the messages and the plan, and the newest recent hook is marked to lead; the hooks prompt prefers the person's own posts over comments; 5 structure patterns per message picked by a hash of the path id, one ask never "X, or Y?"; the why gets each link as one directed sentence (host by role for hosted / guest_of) and `whyInverted` checks it; over-length drafts are cut at sentence boundaries; a big shared employer (university, hospital…) is never the opener. 3 new reported eval checks.
**Numbers:** 6 live strong calls on the d2 and b2 inputs (reconstructed from the round-three dumps). Before → after: Ivy's ask "I know you're at University of Toronto, in the same university as Hannes Röst" → "I saw that Hannes Röst joined the US HUPO … webinar on Nov. 17. Since you're both at University of Toronto, would you be open to introducing me?"; Lea's forward "8k followers on Bluesky, mostly indie developers and game fans … Can I send you her email?" → "has 8k followers on Bluesky. Worth a chat about Lea as a guest on indie development?"; Hannes's opener "Could we meet briefly, or could you suggest one thing to read first?" (69 words) → "I can send a one-page summary of my thesis interests first. Would that be a useful starting point?"; why "Ale … was a guest of Glen Schofield" → "Glen Schofield, creator of Dead Space, who was a guest of Ale "Gengis" Penno on The Party Is Full". 0 lint issues left on all three final drafts (two needed the one regeneration). 702 → 723 tests; offline eval PASS.
**Broke / learned:** reordering hooks newest-first broke the fake model (it reads the first hook) and an e2e expectation, so the prompt marks NEWEST instead of reordering. The stored edge for "Ale with Glen Schofield" is `penno -> glen guest_of`: the extractor's direction for hosted / guest_of is a coin flip, so the why orients by role; the extractor itself still needs a fix.

---

## Sun Dec 6 — Mars + Claude: cold runs read pages while searches finish (D41 follow-up)
**Did:** fixed live round 3's cold-run starvation (a1: 0 targets, an empty plan). Step 3's searches now have their own window and pages start reading as each search answers; extraction's 10 s starts at the first readable page, and results still apply in search order. Round 1 reads at least 10 pages before its early stop. Nobody over 0.5 → the closest candidates come back as `weak: true` targets; nobody at all → step 8 plans from the spec and the pages read (or says in one sentence there was nothing). `parseLinkedInTitle` reads `@` as `at` ("@ Cossette") and returns places as `location`.
**Numbers:** cold goal (a): 0 targets / 15 pages → 3 targets (Derek Vaz @ With 0.6, Shawn Johnston 0.6, Pam Kearley 0.55 @ Forge and Smith), 12/12 pages applied, step 13.0 s; the warm rerun gave the same 3 with the same fits in 45 ms. Cold goal (c): 1 target / 31 pages → 2 targets (Graydon Moffat 0.8, Sherlyn Gregory 0.72), 10/12 pages, step 14.7 s; warm: 3 targets, 12/12, 10.6 s. The fake-world test with one slow search reads 6 of 12 pages under the old clock and 10+ now.
**Broke / learned:** a second warm run of (c) after rebasing onto #98 rescored everyone (Moffat 0.9, Gregory 0.7, Wesel dropped): the new `slug(name)` ids changed every fit prompt, so the cache missed. That's a one-off from the id change, not arrival order. Cold vs warm can still differ when the cold run hits the extraction deadline (aborted reads aren't cached), as D41 says. The web UI doesn't show `Fallback.note` or `Target.weak` yet.
**Next:** render the weak flag and the note in the results screen.

---

## Sun Dec 6 — Mars + Claude: why places and author matches gave nothing live (D39, D42 follow-ups)
**Did:** reproduced live3's zero `place.shared` and zero `authorMatch` on the real pages (4 fetched, 6 orbit calls). Author matches: Kit's "Name / date" byline is read, a Medium/Kit/Substack/Beehiiv subdomain or personal domain spelled from the full name is a handle, and either end of a link may be the page's author (edge stored from the author). Places: the prompt no longer demands one sentence naming both the place and the person, a first-person place under the person's own byline is theirs, and a year may sit just outside the quote.
**Numbers:** A had 0 places in all 9 runs (64 of 65 A-side pages were namesakes, 1 a store front page). Old prompt: 0 places on 3 real pages. New prompt: 3 (newsletter), 3 (thepartyisfull.com), 1 (Wolf's Medium post); 6 of 7 pass `placeOnPage` (EA, two letters, is refused) and 5 have an owner. Mike Arnone's newsletter: 2 edges `names_far_from_quote` → 2 `byline` edges; Wolf's Medium post and site: 2 rejected → 2 `handle` edges.
**Broke / learned:** two live misses are names, not D42: the target "Mike Arone" (his newsletter says Arnone) and "Alessandro Penno" vs `Ale "Gengis" Penno` on Zachary's post. Personas with no public pages will never share a place.

---

## Sun Dec 6 — Mars + Claude: stable ids, org-less merges, one edge per link (D43 follow-up)
**Did:** looked into why 9 live runs had 0 `people.merged` and 4 edges for 2 links. No run ever had two ids for one person. The duplicates were ids drifting between runs (Frank `@x` in c2, `@in-good-company-podcast` in c3) and edges stored twice (`linkedin.com` vs `www.linkedin.com`, `guest_of` vs `hosted`). Fixes: new ids are `slug(name)` (only namesakes get `@org`), so the order mentions arrive in and an uncached org no longer change the id; a person keeps their id and gains the org. New rule 2c merges an org-less id into the same name with an org (vetoed when its headline names another org, or the name fits two orgs), at mention time and in a sweep at the start of `finalPass`. `storeEdge` dedupes on (pair, canonical relation, url without `www.`, quote), with `guest_of(A→B)` stored as `hosted(B→A)`. Memory reuses an existing row's key when the orgs agree and collapses duplicate rows.
**Numbers:** every order of the 6 live mentions (720 orders) now gives one outcome, `brandon-nickerson` (Tiller Digital) and `frank-spadafora` (In Good Company Podcast). It gave 8 outcomes before. c2's 4 edges now count as 2, Frank and Bill's 4 memory rows become 2, and restored `@x` / `@org` pairs emit `people.merged`. 702 → 715 tests; offline eval PASS.
**Broke / learned:** "0 merges" was the right answer for those runs. The real gaps only showed in unit tests: an `@x` id next to an `@org` id never merged, and nothing re-checked when no new mention came.

---

## Sun Dec 6 — Mars + Claude: a shared university is not a shared team (D46)
**Did:** the company link is now a function of the org (`companyLink` in `lib/score.ts`): 0.35 for a normal company or when B was found on D's own team page, 0.12 for a university, hospital, government or very large org, 0.06 when their headlines name different departments or labs. A verified edge is never added to the org link (it is the edge, with the org link as a floor). Discounted paths read "both at {org}" and the why input carries `weakOrg: true`.
**Numbers:** d2 replayed in a fake world: Marinella → Röst (same university) 0.28 → 0.10; Marinella → Morris (his team page) stays 0.21 and is now first; with a lab edge it scores 0.45. 720 → 728 tests (6 score, 2 rank); offline eval PASS.
**Broke / learned:** in d2 there was no Marinella–Morris edge at all, only the org ring from Morris's `/team` page, so a discount alone would have sunk both paths equally; the "same page as D's source" rule is what puts Morris first.

## Sun Dec 6 — Mars + Claude: the Path Card is a media kit (D45)
**Did:** the card API now serves a `creator` block on both views: name, handle, Stan Store and booking links, up to 3 offers, audience, platforms, and `proof` (only the path's verified edges and the places shared with D). Frozen with the card from the run snapshot, no new column. Text Bridge asks creator-first ("a brand deal, a podcast slot, a collab?", then "Send your Stan Store or link-in-bio") and, when the run read offers, says the card shows what you sell. The demo card fixture carries a filled-in block for the frontend; `eval/goals.example.json` has brand deal / podcast / collab / sponsor templates. The engine is untouched (D34).
**Numbers:** 702 → 708 tests; offline eval PASS. No live calls.
📸 the target view with Kay's course, call and audience above the path receipts

---

## Sun Dec 6 — Mars + Claude: Your voice learns from the Stan Store bio and posts (D38 follow-up)
**Did:** "Your voice vs Generic" only works with writing samples, and they came only from what the model picked out of Readability's text, which drops a store's bio. Step 1 now reads A's own pages with `fetchPage(..., { keepShort: true })`, which adds `Page.ownText` (whole body, short lines kept; `text` unchanged), and takes samples in code: the Stan Store bio and block descriptions, first-person passages on A's links and link-in-bio targets, and the first 2 posts of A's own Substack / Beehiiv / Medium (read alongside the profile call, 2.5 s cap each). Boilerplate, links, menus and quoted voices are dropped; first-person first, 4 per page, 8 in all. Each sample keeps its page and kind in `normalized.styleSampleSources`, so the UI can say "learned from your Stan bio".
**Numbers:** 2 real public stores through fetchPage: one gave 4 samples (bio + 3 descriptions), and the full step 1 run live took 3.7 s with `hasVoice` true; the other gave 4 (4 block descriptions; its bio is a 28-character label, under the 40-character minimum), `hasVoice` true. Kay's fixture run now has 5 samples (it had 1). 700 tests; offline eval PASS.
**Broke / learned:** a Substack home page read directly is a subscribe page with a testimonial in quotes and no post links; `/archive` lists the posts. A Bluesky profile gives no text through fetchPage (null), so it adds nothing. A separate cache key for `keepShort` broke the eval's offer re-check (it reads the default key), so `keepShort` adds a field to the same cache entry instead.

---

## Sun Dec 6 — Mars + Claude: the outreach says what the creator sells (D44 follow-up)
**Did:** the messages prompt now gets A's Stan Store offers (at most 3) and audience: the opener and the forward may introduce the creator with one offer and who it's for when it fits D's work; never a pitch, a link or a price; the ask to B skips it when B knows A well (closeness 3). The linter checks it in code (`offer_unknown`, `offer_count`, `offer_price`, `offer_to_b`) inside the same one-regeneration flow. The earn-a-link prompt gets the offers too. New blocking eval check `Offers named are A's offers`.
**Numbers:** 6 live strong calls on Kay's fixture (routine course $49, routine call $35, "people with acne-prone skin"). Before: Kay is "I review skincare for oily skin on YouTube" everywhere. After: the opener and forward add "run a 4-week oily-skin routine course for people with acne-prone skin", no price, no second offer; Jordan's ask (closeness 3) leaves it out; Sam's ask (closeness 2) mentions it once; one earn-a-link step ties the course to Maya's creator fund. 0 offer lint issues on all three live drafts. 688 → 702 tests; offline eval PASS.
**Broke / learned:** the first Title Case detector joined "Glass Skin Masterclass and a Routine Call" into one title that contained a real offer and so passed; "and"/"a" no longer join a title.
📸 the opener before/after: "I review skincare for oily skin" → "…and run a 4-week oily-skin routine course for people with acne-prone skin"

---

## Sun Dec 6 — Mars + Claude: a Stan Store link says what the creator sells (D44)
**Did:** step 1 now reads A's Stan Store (directly, or behind their Linktree with a 3 s budget) and `parseStorefront` reads each offer in code: title by the product link's slug, renamed cards by their price line, price, kind (digital product, coaching, course, community, membership, event, freebie) and the display name as an alias. The profile prompt, only when there is a store, adds missed offers and a one-line `audience`. Every offer must be a substring of A's page text before it is stored. New optional `normalized.offers` / `normalized.audience`; the spec prompt uses them to match brands' customers and price point (and adds one audience mustHave). Kay's fake world got a Stan Store page built in the real shape, and the eval checks her two offers are read and re-verified offline.
**Numbers:** 3 real stores read through fetchPage (uncapped parse): 2 of 2 offers; 26 of 26 (23 by slug, 3 coaching tiers by layout); 19 of 31 product links on a store with many renamed cards (6 by slug, 13 by layout; one community card took its description as the title). 688 tests; offline eval PASS. Live spot check (Philip Blackett's store, "get a wellness brand to sponsor my podcast"): audience "Adults over 40 seeking more energy, health, and clarity in midlife"; the spec's orgTypes became midlife supplement, sleep and recovery brands, with mustHave "Brand's customers include adults over 40". The first try returned no audience: it sat after a long offers list, so it moved first.
**Broke / learned:** fetchPage's text ran product cards together ("…RESALE$200$300SAM'S FACELESS…") until the block line-break fix on main; repeated short lines like "$17$27" are still dropped by cleanText, so many prices are missing, and an offer just has no price then.
📸 the spec chips turning from "skincare brands" into brands whose customers match "people with oily, acne-prone skin"

---

## Sun Dec 6 — Mars: the target's own words count, team pages stop making fake links (D42)
**Did:** `pageAuthorMatch` (handle in the URL, or a full-name byline / LinkedIn result title) lets a first-person quote on the author's own page stand in for the author's name; the other person must be named inside the quote. Edges record `authorMatch: "handle" | "byline"`. Roster lines that never name the target ("Vishu Mahajan, Head of Design") go to the org-ring check instead of becoming edges. `fetchPage` breaks lines inside block elements, so team cards no longer read "Jamal HaymourCRO". The orbit prompt asks for 8+ word quotes with the full name and role lines as org entries on team lists.
**Numbers:** 560 → 590 tests (+1 new eval check, `Author matches re-derived (D42)`); offline eval PASS (10 edges re-verified, 0 blocking failures). The live smoke lost 37 of 96 candidates to `name_missing`, five of them Mike Arnone's guests on his own profile; the fixture version of that quote now passes on `linkedin.com/in/marnone` and still fails on a third-party page.
**Broke / learned:** Readability drops whitespace-only nodes *between* blocks, so the separator has to go *inside* each block element. Deriving a known LinkedIn handle from `person.urls` is unsafe on its own (Ruwan was mentioned on `/in/marnone`), so a slug counts only if it is spelled from the person's name.
**Next:** live rerun of goal b to count recovered guests; UI label "from Mike's own post".

---

## Sun Dec 6 — Mars + Claude: three small follow-ups
**Did:** step 8 now tells the model who is asking (a "Who's asking: <aboutA>" line in both earn-a-link prompt branches). `parseLinkedInTitle` no longer makes a tagline the org: a candidate that reads like a sentence (ends in . ! ?, more than 5 words, or a gerund plus lowercase words) stays in the headline, and "Acme | Building the future" / "Acme – Building the future" keep Acme. With PUBLIC_BASE_URL unset and PORT set, the default is http://localhost:$PORT, and `npm run doctor` warns when PUBLIC_BASE_URL is localhost under NODE_ENV=production or on Railway.
**Numbers:** 643 tests (+8 cases in 4 files); offline eval PASS. No live runs.

## Sun Dec 6 — Mars + Claude: messages pass a rubric; voice from a style card (D38)
**Did:** the writing prompt now states a founder's rubric (ask ≤ 90 words naming the shared thing, forward ≤ 70 in B's voice, opener ≤ 60 leading with D's own recent thing, one easy out, a goal-shaped next step, sourced topic talking points) and `lib/messages.lint.ts` enforces it offline, with one regeneration and best-of-two. Your voice gets a style card (fast, temperature 0, once per run) plus 2–3 samples; no samples means Generic, with a debug event. Hooks get past/upcoming labels against TODAY. The why names both people per edge with the relation verb and ends on the weakest link. The mock demo's three messages were rewritten to pass the rubric (they said "Jordan Park suggested I reach out").
**Numbers:** 11 live calls on two fixtures (Kay → Jordan → Maya; Kay → Felix Grant of Patchwork Agency → Dev Rao). Before: 4 of 4 drafts failed the linter (openers 91–114 words, one "suggested I reach out", 13 instruction-style talking points). After: 4 of 4 first drafts passed, openers 49–58 words. 532 tests (+19); offline eval PASS.
**Broke / learned:** raw samples alone barely moved the text: both styles opened "Hi Maya, I saw…". With the card, Your voice drops the greeting and sign-off (Kay's samples have none) and Generic keeps "Hi Jordan, … Thanks, Kay". `verifyQuote` can't check a 4-word phrase (too short), so card phrases are checked by normalized substring. "I'm" was being flagged as an unknown proper noun.
📸 the same ask, Your voice vs Generic, side by side

---

## Sun Dec 6 — Mars + Claude: earn-a-link plans that read like a friend's advice
**Did:** The step 8 prompt now gets today's date and a past/upcoming/undated label on every hook and source (`parseDates`/`dateLabel` in `lib/hooks.ts`: Month D, YYYY · D Month YYYY · YYYY-MM-DD). Past events can only be mentioned in the past tense. Steps must start with a verb, name one sourced thing, fit a peer in A's field and stay under 30 words; "engage with their content", "add value", "get on their radar" and "as a fan" are banned. The hooks prompt keeps event dates in the hook text. New blocking eval check `checkFallbackQuality`: known url, ≤ 40 words, no banned phrase, no attending a past event.
**Numbers:** 8 live calls (2 hooks gathers, 3 before/after pairs). Creator (Kay → Oyéta Kokoroko) and agency (Marcus → Stefan Katanic): every after-step names a dated post/episode, 27–34 words; the Nov 25 workshop is "she ran November 25", never "attend". Before: "Engages with her venture story", "Makes you visible by engaging thoughtfully".
**Broke / learned:** The first after-prompt asked for 25-word actions and got 41-word steps; a combined "under 30 words" rule fixed it. Step 8 doesn't pass `aboutA`, so the model only knows A through the goal; a one-line follow-up in `8-fallback.ts`.

---

## Sat Dec 5, late — Mars + Claude: one person, one id; exact honesty counts (D43)
**Did:** `PeopleIndex` rule 2b (`samePerson`): same full name + same org by `sameOrg` ("Tiller" ⊂ "Tiller Digital"), a shared url/handle, or a headline naming the other org; checked on arrival and against existing same-name ids, so merges now fire (`people.merged` + `applyMerge`). `RunHandle.emit` sends `person.near` once per (person, target) plus the org → linked move; later edges go out as the new `edge.added` (reducer adds the edge). `edgesVerified` / `edgesRejected` / `people` are recomputed from the snapshot (`exactCounts`).
**Numbers:** live run before: 0 merges in 9 runs, Luka ×3 / Pauline ×4 `person.near`, 58 "verified" for 47 distinct links. 560 → 570 tests; offline eval PASS.
**Broke / learned:** a counter that adds 1 per stored edge lies as soon as evidence repeats; count distinct facts from the snapshot instead.

---

## Sun Dec 6 — Mars + Claude: step 3 picks the same targets twice (D41)
**Did:** Found why warm reruns changed targets and fit scores: round 1 stopped at whichever 12 people arrived first, a person kept whichever mention arrived first, and all fresh candidates went into one fit call, so one extra person changed the prompt, missed the cache and re-scored everyone relative to a new list. Now pages apply in search order (the early stop counts that prefix), fit runs in 3 chunks by a hash of the id, and the pick is a pure `choose()`. The spec's `mustHave` and source dates reach the fit prompt; a `violates` answer caps fit at 0.3 in code. Target orgs go through `targetOrg` (no more 120-character ids), LinkedIn orgs over 60 characters stay in the headline.
**Numbers:** 545 tests (8 new; the shuffled-arrival test fails on the old step 3). Agency goal live, three runs back to back: cold run Wendy Covey 0.72, Arsh Sanwarwala 0.6, Afton Negrea 0.5 (extraction hit 10 s, the morphsites page was aborted); warm run 2 and warm run 3 both Wendy Covey @ TREW Marketing 0.72, Pete Fairburn @ morphsites 0.6, Tom Savage @ morphsites 0.6, identical reasons; run 3's step 3 took 28 ms (every fit chunk a cache hit). Wendy's 0.72 held across all three even though run 2 had more candidates.
**Broke / learned:** A cold run that times out still differs from the next one, because aborted page reads aren't cached. That's the remaining source of "different targets", and it only goes one way: more people, never fewer. The model's must-have for this goal was "B2B SaaS website experience", not location; "unconfirmed" reasons land at 0.5-0.6 as the prompt asks.
**Next:** "Jonathan Steele at Building relationships to grow with Vena." came through as a LinkedIn org (a tagline after "at"); worth a look.

---

## Sun Dec 6 — Mars + Claude: Bridge remembers who you know (D40)
**Did:** taps now outlive the run. New `known_people` table and `lib/memory.ts`: `applyKnow` remembers each tap (closeness, voice note) for the run's owner (the Text Bridge phone handle, else the first link, else the full name), and the next run, on any goal, glows a remembered person the moment they appear in an orbit, labelled "You told Bridge you know Jordan Park (Sun Dec 6), know well". The suggestion edge is `evidenceVia: "memory"` and never enters `snap.edges`, so it can't make a path without a fresh tap. Text Bridge's last text adds "I'll remember you know Jordan next time." `MEMORY=0` switches it off; `forget(ownerKey)` deletes; 500 people per owner.
**Numbers:** 535 → 550 tests; offline eval PASS (the eval runs with `MEMORY=0`, its taps are scripted).
**Broke / learned:** a replay re-emits the source run's events, which would have shown one Text Bridge sender's memory to another with the same profile line, so replays drop memory suggestions and recall their own owner's. The web owner key is a claim, not a login (noted in D40).
📸 Text Bridge, second goal from the same phone: Jordan is number 1 before you reply.

---

## Sun Dec 6 — Mars + Claude: search breaker and phase 2 keeps its paths
**Did:** #81: the search fallback was sticky for the whole process, so one 429 burst moved every later search (and the stage run) to the fallback, cold for everything `npm run warm` cached on the primary. Now a circuit breaker: 2 failed primary calls in a row open it for 60 s, then one no-retry probe closes or re-opens it; `debug` events `breaker:open|half-open|closed`. Search cache keys stay per provider (results differ), but `search()` checks the primary's entry first in every state, so warmed queries hit even while the breaker is open. #79: a fatal model error (401/402, no credits) in phase 2 after `path.ranked` no longer fails the run; it emits a recoverable `error` + `step.progress` ("Messages unavailable … Your paths are kept."), skips the rest of phase 2, sets `snap.partial`, and ends with `run.completed`, so the Results screen keeps the paths. Recoverable on purpose: `app/state.ts` sends any non-recoverable error to the error screen.
**Numbers:** 553 tests (+9); offline eval PASS.

---

## Sun Dec 6 — Mars + Claude: the orbit leans toward the user's world (D39, #54 Ideas 1+2)
**Did:** lead affinity: the model still proposes the follow-up searches, and `lib/affinity.ts` decides the order from one weight table (aLinked name +4, A's org +3, school or city +2, platform +1.5, topic Jaccard 0–2, −1 per page already read from that domain). The feed says why: "Following lead: Creator Week 2025 panel — mentions Toronto, like you". Shared places: the orbit prompt also returns `places`, each checked with the unchanged `verifyQuote` plus "the quote names the place" and "the person is named within 600 chars"; `lib/places.ts` matches A's places to targets' and ring-1 people's in code (Jaccard ≥ 0.8, same year). New additive `snap.places`, `place.shared` event and profile fields `schools/locations/platforms/topics`; shared places reach the talking points as hooks.
**Numbers:** 508 → 524 tests; offline eval PASS (10 edges re-verified, 0 blocking failures, 8 bad model outputs caught, +1: the fixture's made-up "Milan Beauty Summit" place). In the fake world the Toronto lead, listed last by the model, runs first, and Kay's "CreatorWeek 2025" matches Maya's and Jordan's "Creator Week 2025" with both quotes re-verified.
**Broke / learned:** the domain penalty finds a lead's domain by title overlap, so "Glow Recipe creator summit workshop" maps to Maya's LinkedIn result title (2 linkedin.com pages read, −2) rather than the team page. Deterministic, and arguably right (it pushes away from LinkedIn), but worth watching when tuning. No live run yet: the weights are untuned guesses.
📸 the feed line "— mentions Toronto, like you" next to the orbit

---

## Sun Dec 6 — Mars + Claude: demo doctor, warm-up and run resilience
**Did:** `npm run doctor` (scripts/doctor.ts): a PASS/WARN/FAIL preflight for Node, env names, the database and migrations, disk, the pinned runs, `ALLOW_MOCK`/`MESSAGING`/`PUBLIC_BASE_URL`, and one tiny live call each to search, the fast and strong models, a page fetch and Jina; exits 1 on a critical FAIL. `npm run warm` (scripts/warm.ts) runs phase 1 once through the normal runner so the stage run is live but mostly cache hits; it shares argument parsing and the event printer with `npm run cli` (scripts/cli-shared.ts). Resilience audit of the runner and steps: the runner now leaves behind a step that ignores its signal 5 s after its timeout (partial, "Took too long" progress, late rejection swallowed); anything that escapes a phase ends it with one fatal `error` instead of a silent hang; snapshot and event writes and subscribers can't throw into a step; step 2's strong call stops at 8.5 s so the fast retry can answer inside 12 s (it used to get 0 s); step 7 waits for every path before finishing, so no `messages.ready` lands after `run.completed`. SSE sends `: open` at once and pings every 10 s (was 15 s); the client watchdog re-attaches after 35 s of silence. Search failover was already covered (search.test.ts).
**Numbers:** doctor on the dev laptop: 1.5 s, search 467 ms, fast 676 ms, strong 766 ms, page 612 ms, Jina 1479 ms. 517 tests (+9); offline eval PASS.
**Broke / learned:** filed #79 (a fatal model error in phase 2 hides paths already ranked), #80 (a step left behind can still write to the snapshot) and #81 (the search fallback stays on for the whole process, so one 429 burst moves the stage run off the warmed provider's cache).

---

## Sun Dec 6 — Mars + Claude: Text Bridge over real iMessage, code half (#59)
**Did:** `MESSAGING=bluebubbles` now works end to end in code. `lib/messaging/bluebubbles.ts` posts to BlueBubbles' `/api/v1/message/text` (chat `iMessage;-;<handle>`, AppleScript), falls back once to `/api/v1/chat/new` when the chat doesn't exist, splits at 600 characters like the sim, and sends ~1 text per second per chat. `POST /api/sms/inbound?secret=` takes the new-message webhook, ignores Bridge's own texts, dedupes on the message guid (new `inbound_messages` table) and hands the text to the same conversation engine as the fake phone. Mac checklist in `dev/demo/imessage-setup.md`.
**Numbers:** 508 → 527 tests; offline eval PASS. Nothing run against a real BlueBubbles server yet.
**Broke / learned:** the password is BlueBubbles' query-string auth, so send errors are rebuilt from the status code alone and never carry the URL. The macOS 26 smoke test and the real-iPhone round trip are still open for a person at the Mac.

---

## Sun Dec 6 — Mars + Claude: page reads stop at 10 s, Jina hedged after 3 s (D37)
**Did:** shortened the orbit's tail. `fetchPage` now gives the direct fetch 5 s to its headers (8 s total), starts Jina in parallel after 3 s, takes the first good body and aborts the other, and gives up at a 10 s per-page deadline in favour of the search snippet. It resolves at once on the step signal even if a request ignores it, and never requests a blocked host (`BLOCK_DOMAINS`, D31 brokers). Caching unchanged (failures and snippets 1 h, aborts never). New `lib/fetchPage.timing.test.ts` on a fake clock.
**Numbers:** worst-case page read 18 s → 10 s; direct-slow/Jina-fast page ~3.5 s instead of 8 s + Jina. 508 → 516 tests; offline eval PASS. No live run yet: the next one should show the orbit ending nearer the ~25 s where its work was done.
**Broke / learned:** a hedged Jina call costs a Jina request for every page whose direct fetch takes over 3 s; with the 6-slot page pool that's fine. The 5.6 s hooks call in the same tail is untouched.

---

## Sun Dec 6 — Mars + Claude: Text Bridge on a fake phone (#58)
**Did:** text Bridge a goal and it texts back. `lib/messaging/` has a `Transport` (`MESSAGING=sim`, BlueBubbles is #59), the in-memory sim behind `/dev/phone` (`POST /api/sms/sim`, `GET /api/sms/sim/stream?from=`), and a per-sender state machine (new → profile → researching → numbers → done, stored in a new `conversations` table) that drives the runner like `scripts/run-cli.ts`: startOrReplay, `1 know well …, 4` → applyKnow taps, phase2, then the path, 3 talking points, the ask to B and a Path Card link, each text ≤ 600 characters. It only ever replies to the sender.
**Numbers:** offline on the pinned synthetic `demo` run: goal → profile → 4 numbered people in ~5 s → reply with the recorded taps → path, points, ask and card in ~1.5 s. 475 tests (+22).
**Broke / learned:** offline, a reply whose taps differ from the recorded run's (e.g. just `1`) runs phase 2 live and fails without keys (texted back as "Something went wrong: MODEL_STRONG is not set"); only the recorded taps replay.
📸 the fake phone thread, goal to Path Card link in one screen

---

## Sun Dec 6 — Mars + Claude: A-side pages must name the user's org (D35 follow-up)
**Did:** closed the follow-up #71 left open. The live "Marcus Chen" (SaaS founder, Toronto) got linked to a cardiologist from a page naming "Dr. Marcus Chen" in full, which passes the tightened `findName`; the anchored query was the only guard. Now `pageAboutA` (`lib/steps/aside.ts`) applies D30 to A-side search pages: one of A's own links (or a link on A's link-in-bio page), A's handle, or A's org (profile orgs, A's org, headline orgs). With no org, every anchor word the search used must appear (one word like "Toronto" would still admit the cardiologist). Failing pages are still extracted so their links land in `snap.rejected` as the new `not_about_a` reason (labelled in the honesty counter); nothing from them is stored.
**Numbers:** 474 → 480 tests; offline eval PASS (10 edges re-verified, 0 blocking failures). The research fixture's A-side collab page gained one line naming `@kaybeauty`, since it named neither Kay's handle nor both anchor words.
**Broke / learned:** this costs one fast extraction per refused A-side page (at most 8) so the honesty counter can show what was refused. Recall drops for pages about A that name neither A's org nor handle; same deliberate trade as D30.

---

## Sun Dec 6 — Mars + Claude: the orbit already ends when idle; the 40 s runs are stragglers
**Did:** two live CLI runs looked like the orbit always waits out its budget: run 1 (one target, 33 pages, 0 people) took 39.7 s with a 12 s silent gap (56 s → 68 s) at the end; run 2 took 25.2 s. The step already resolves on `q.idle()` (nothing queued, nothing running), which is how run 2 ended early, and work pushes its follow-ups before it settles, so there's no microtask window where it looks idle too soon. Run 1 was waiting on something still running: an earlier run in `data/bridge.db` (orbit 35.5 s, not partial) ends right after an 18 s page read (8 s direct timeout, Jina, then the snippet, then skipped as a namesake) and a 5.6 s hooks call, with silence in between. No code change; added `4-orbit.idle.test.ts` (fake clock: idle finish with no timer, the lead round runs before the end, no finish while a page is pending, 40 s bound when model calls hang) and two queue tests, and wrote the endings into 05 § Step 4.
**Numbers:** 474 → 480 tests; offline eval PASS.
**Next:** the tail is the slow page path and the hooks prefetch, not the queue. Shortening it means a faster give-up in `fetchPage` when nothing else is queued, or letting hooks finish in phase 2: both cut research a little, so they need a decision first.

---

## Sun Dec 6 — Tim + Claude: A-side edges must name the user; cleaner LinkedIn names (D35)
**Did:** two live CLI runs showed the A side linking the user to namesakes as verified edges at 0.8: "Marcus Chen" (SaaS founder) got `collaborated` with a cardiologist ("Dr. Marcus Chen and Dr. Catalin Loghin speaking on cardiac CT") and `guest_of` Dave Ramsey from a quote that never names him; "Priya Raman" got `collaborated` with Julie Sweet ("the incredible work Priya and Accenture CEO, Julie Sweet…") and `guest_of` an Accenture podcast guest; one edge's 89-char quote didn't contain the linked person's name. `acceptEdge` already requires both names within 600 chars of the quote, but `findName` counted a bare surname as the person, so a stray "Chen" satisfied it. Now a surname or first name alone never counts; the full name, "first last" without the middle name, and "F. Last" do (D35). A-side queries are anchored to A's org, else two distinctive words from the about line, and skipped when there's nothing to anchor on. `parseLinkedInTitle` drops trailing credentials ("marcello gortana, mba" → "Marcello Gortana", "Douglas Lui, CPA, CA" → "Douglas Lui") and title-cases all-lowercase names, so ids and `findName` work. Step 8 no longer ends a one-weak-target run with an empty plan: with no hooks it plans from the target's checked sources (source quote, org evidence, verified edges), and the eval's earn-a-link check accepts exactly those urls in that case.
**Numbers:** 423 → 441 tests; offline eval PASS (10 edges re-verified, 0 blocking failures).
**Broke / learned:** the recall cost is prose that refers to someone by surname only with their full name more than 600 chars away ("Lee booked Park"); that used to pass and is now `name_missing`. Pages are not yet gated on A's org the way D30 gates a target's pages (needs a change in `extract.ts`).

---

## Sun Dec 6 — Claude: review follow-ups for any-goal research (D34)
**Did:** `headlineOrgs` read job titles as orgs ("Head of Partnerships at Glow Recipe" gave "Partnerships", "Head of Growth @ Stripe" gave "Growth" and missed Stripe), so orbit ran a name-only `"{name}" "Partnerships"` query and a page that just said "partnerships" counted as about the target (the D30 namesake hole). Now only the employer part counts: the last "at X" / "@ X" of each headline part, and "of X" only after founder, owner, CEO, president or partner. Step 3 stops round-1 extraction once 12 people with an org are in and sizes the retry's fit reserve from round 1's measured fit call (it was the 2 s floor, so the retry's fit call was cut off). Org-less candidates the goal doesn't name are recorded as rejected (`target_no_org`) and no longer sent to the fit call. Spec org names lose bracketed notes ("Fuze (Toronto)"); "(not Canadian, skip)" orgs are dropped. Ties capped at 2, matching the two wave queries.
**Numbers:** 453 tests with main merged in (+6 on this branch); offline eval PASS.

---

## Sun Dec 6 — Tim + Claude: research works for any goal (D34)
**Did:** removed the creator and media vocabulary built into research. The spec now returns `ties` (how people in the goal's field show they worked together) and the wave queries use them; orbit, lead and hooks prompts and objectives list every kind of tie (clients, vendors, hires, co-authors, investors, events); the org-ring cap prefers the spec's roles; the fit prompt scores a person's own role (a guest or customer next to a decider scores at most 0.3); the path explanation knows who each edge connects. Target picking keeps model scores across its two rounds and gives the retry an extraction cap (it was usually the 2 s floor, fixed in the follow-up below); retry queries are `"{org}" team OR about`. A company named in a target's headline ("Founder of Harborview Web Design") counts as theirs and gets a query.
**Numbers (live, through the app, no mock):** podcast goal: 3 targets, 3 verified links, path + messages in ~20 s after a tap. Agency goal ("Find a small web design agency to rebuild our company website", HVAC owner in Austin), 3 runs: the spec's ties were `"case study" OR client OR portfolio` and `testimonial OR review OR "website by"`. Run 1 lost its fit scores to a timed-out retry and picked a 0.3-scored person; run 3 (all fixes): Isaac Simon, Founder/Owner of Austin Web and Design (0.9), and Austin Miedema (0.6) with his co-founder found on harborviewwebdesign.com. 425 tests; offline eval PASS.
**Broke / learned:** a LinkedIn title's last part can be an old or side employer ("Logos") while the headline names the person's own company. Tavily returns few LinkedIn profiles below founders, so org rings stay thin.
**Next:** junk LinkedIn "names" that are company pages ("Logos Travel Support Logos") still reach the org ring.

---

## Sun Dec 6 — Mars + Claude: connections CSV without a company column
**Did:** LinkedIn's Connections.csv loses its Company and Position columns on Dec 20, 2026. The parser already read columns by name, so the new header parses; the #31 booster now glows an orbit person from a company-less row only on an exact normalised full-name match (two or more tokens, never surname-only), labelled "your LinkedIn connection (no company in export)", and never adds such a row to an org ring. Rows with a company work as before.
**Numbers:** 423 tests (+3).

---

## Sun Dec 6 — Tim + Claude: motion, typing suggestion, skeletons (D33)
**Did:** GSAP motion across the app: screen fades, people staggering into the orbit as they arrive, path cards rising in, the research progress bar easing per step, count-ups on the honesty counter and the tap count, a press squeeze on buttons. The empty goal field types out example goals behind an iMessage-style typing bubble (Tab or click takes one); the example cards rotate through eight goals for any purpose, tilt toward the pointer and type the goal in. Skeletons for target tabs, orbit chips, the path cards while ranking, messages and the Path Card ladder.
**Numbers:** 420 tests; offline eval PASS. Headless Chrome on a production build at 1440 × 900 and 375 × 812 (mock, pinned demo, stored no-path run): all scenes pass, no console errors beyond the expected 404s, layout shift 0 at rest. Under reduced motion the suggestion is a static example and everything is visible at once.
**Broke / learned:** A transform on the screen wrapper would make the phone's fixed bottom bar position against the wrapper mid-fade, so screens fade with opacity only. Fading the server-rendered Path Card in would hide content already on screen, so it only gets press feedback.
📸 `dev/docs/images/motion/typing.gif`
**Then:** Inline goal autocomplete (ghost text; Tab, → or Esc) from curated templates, and character limits with a counter near the limit that shakes and turns red on a blocked insert or an over-long paste. 433 tests; offline eval PASS; both sizes checked in headless Chrome. Learned: the global `:focus-visible` outline is unlayered, so it beats Tailwind utilities and drew a box inside the card around the goal field. Text fields now show focus with a soft background instead.
📸 `dev/docs/images/motion/after-desktop-autocomplete.jpg`, `after-desktop-limit.jpg`
**Then:** Person-first examples and suggestions (no customers or leads); the submit button moved out of the card to sit centred under it; a why-line under the links; springy hover states and a faint dot grid behind the hero. 435 tests; offline eval PASS; all scenes pass at both sizes. Broke / learned: an earlier edit had pasted the typing-dot rules into the reduced-motion block, so under reduced motion chips and skeletons got dot styling. Fixed, and the typing dots and caret now stop too.
📸 `dev/docs/images/motion/after-desktop-input-v2.jpg`, `after-mobile-input-v2.jpg`

---

## Sun Dec 6 — Tim + Claude: earn-a-link stays on the current org; spike speaks Tavily
**Did:** the fallback and hooks prompts now get the target's org. Run 6's plan told the user to review a product from Rachel Aaron's previous employer (Bubble) and tag BYOMA; the fallback prompt now keeps every step on the current org, and the hooks prompt names an earlier employer when a hook is from one. `spike/recognition.ts` accepts `SEARCH_PROVIDER=tavily` (raw page text with the result, LinkedIn titles only), so the spike runs on our current key.
**Numbers (live):** run 7, same goal, 35 s: 3 steps, all about BYOMA; the Bubble launch post appears only as a comment topic. 405 tests; offline eval PASS.
**Next:** the spike (#2) needs `spike/goals.json` from real teammates and someone to answer "Know them?".

---

## Sun Dec 6, early — Tim + Claude: visual restyle and shorter copy (D32)
**Did:** Restyled every screen (input, orbit, popover, boosters, results, messages, Path Card panel, no-path plan, card bridge and target views, OG images, debug overlay, loading, error, 404) and cut the copy. The first pass (bright creator style) was rejected on review as agentic and asymmetric; the second pass is calm and grid-based: Inter only, one container and spacing scale, a sticky top bar with the goal as a search pill, a sticky action panel beside the orbit (a bottom bar on phones), a progress line instead of the pulsing live feed, skeleton loading, equal-height card grids on the no-path screen. Drove the whole flow in headless Chrome at 1440 × 900 and 375 × 812 against a production build on mock, the pinned demo and stored runs (create card → vouch → book → ladder at Accepted; CSV and name boosters). Before shots are from `main` (232434a), also a production build.
**Numbers:** 402 → 405 tests. Layout shift 0 at rest on every screen; while people stream in, the orbit shifts 0.03 on desktop and 0.12 on the phone list (was 0.49). Only console noise left: expected 404s (`GET /api/cards?runId=` when a path has no card yet, an unknown run, an unknown card).
**Broke / learned:** Two old bugs on the way: `KnowAnyone` and `MutualsPaste` shared a React key, so "Know anyone at {org}?" rendered twice; the phone list could show a person twice while they moved from the org ring to linked. The new title template doubled "· Bridge" on card pages until those titles were made absolute. Favicons for the fixtures' `.example` domains were 404ing; reserved test domains now get the letter avatar. The orbit's centre block is sized by `orbitGeometry` (216 px tall), so a taller centre node collides with ring-1 chips: keep it within that box.
📸 Before/after in `dev/docs/images/restyle/`.

---

## Sat Dec 5, 11:55 PM — Tim: first live runs, namesakes and data brokers (D30, D31)
**Did:** wired keys locally (OpenRouter, Tavily as the search provider) and ran the same goal live 6 times ("Get my first paid brand deal with an indie skincare brand", Haiku 5.5 fast, Sonnet 5.5 strong). Fixed what the runs showed: org in every name query, a target's pages must name its org, leads must name the org / a linked person / a verified page, LinkedIn title parsing, no-org unnamed targets, LinkedIn colleague titles into the org ring, people-data brokers blocked, the CLI no longer searches its placeholder name.
**Numbers (live):** run 1: 64 s, 99k tokens, **$0.036**, 30 searches; 2 targets, 5 people all around one target, 1 "verified" link that was a namesake's, 5 of 6 leads about other people, empty earn-a-link plan. Run 6 (mostly cached): 2 targets (Rachel Aaron @ BYOMA fit 0.95, Kathy Yang @ Cocokind fit 0.65), 7 people (1 + 6), 0 namesake links, 0 broker pages, 3-step earn-a-link plan. Fresh runs cost $0.025–0.036, far under the 280k-token estimate.
**Broke / learned:** a namesake's page passes `acceptEdge` (the name really is next to the quote): only the org tells them apart. People-data brokers (rocketreach, wiza) made the biggest org rings, with emails and phone numbers in the quotes. Fit scores move when the candidate list changes (Claudia Teng: 0.50, then 0.25). Tavily returns few `site:linkedin.com/in` results. On Windows, `tsx` can exit 127 with a libuv assertion after `run.completed`; the run is fine.
**Next:** the spike (#2) on 10 real goals; nobody was tappable here, so paths are still unmeasured live.

---

## Sat Dec 5, ~7 PM — Mars + Claude: first live end-to-end runs
**Did:** two live `npm run cli` runs on a generic creator goal ("brand deal with an indie skincare brand"), then fixes:
- **Timeouts:** native `AbortSignal.timeout()` signals reachable only through `AbortSignal.any()` can be garbage-collected before they fire. A page read hung 50 s and the 40 s orbit step ran 79 s. `lib/http.ts` now has timer-backed `timeoutSignal` / `anySignal`, used everywhere.
- **Namesakes:** the quote check proves a sentence is on the page, not that the page is about our person. "Bill Baker" (founder of Consonant) picked up a brewer's and an architect's collaborators. Target pages now must name the target's org or a handle (`aboutFocal`), and the org rides on every wave query.
- **Target fit:** the strong fit call didn't finish inside the 20 s step, so targets were picked by arrival order (three founders, all fit 0.5, while a Director of Brand Marketing was unscored). Extraction now stops at 10 s, the step has 24 s, and a deterministic `specFit` ranks people if the fit call still fails.
**Numbers (LIVE):** run 1: 112 s, targets all fit 0.5 (unscored), 9 people, 3 of them a namesake's. Run 2: **41 s**, targets scored 0.85 / 0.75 / 0.70, 5 people, 1 namesake page skipped, 0 wrong-person links. No taps, so 0 paths; earn-a-link gave 3 sourced steps. 406 unit tests.
**Broke / learned:** orbit yield is low: 58 pages read, only 4 verified links. Founders of small brands have thin public circles. That's the next thing to tune, and the spike will say whether it matters.
**Then (same session):**
- **Orbit prompt:** the quote must name the other person close to where the target is named, and podcast or event hosts and co-guests count. Same goal: verified links 4 → 9, rejected 4 → 0.
- **Same-person targets:** "Bill Baker @ Consonant" and "@ Consonant Skincare" became two targets; `distinctPeople` keeps one.
- **Reasoning effort:** Claude 5.5 reasons by default on OpenRouter and can't turn it off. `reasoning: { effort: "low" }` (env `LLM_REASONING_EFFORT`, default low): a 60-word message 663 → 124 tokens, 4.2 → 1.4 s. The messages call had been 2,443 tokens in 18 s, and one of two paths timed out at 25 s.
- **The ask to B** read like fan mail when the tap had no voice note. The prompt now gets the tapped closeness ("A knows them well") and must not write to B as a stranger.
**Numbers (LIVE, research cached):** phase 2 with one tap: rank 1.4 s, messages 14 s (was 25 s+ with a timeout). Fresh run end to end: spec 6 s, targets 14 s, phase 1 done at 48 s.
**Next:** the spike (#2) once the goals are filled in. Targets still vary between fresh runs (a different spec changes everything downstream); pinning a demo run makes the demo stable.

---

## Sat Dec 5, ~6 PM — Mars + Claude: live keys, models, Exa search (#3, #4)
**Did:** first live calls. Models chosen: `MODEL_FAST=anthropic/claude-haiku-5.5` ($0.10 / $0.50 per M tokens), `MODEL_STRONG=anthropic/claude-sonnet-5.5` ($2 / $10), `MODEL_VISION=anthropic/claude-haiku-5.5`: cheap enough for ~$0.20–0.30 per live run. Exa search now follows Exa's build-with-exa guidance: an `objective` on every pipeline search (`lib/objectives.ts`), `contents: { highlights: true }` instead of truncated text, and `EXA_API_KEY` accepted when `SEARCH_API_KEY` is empty.
**Numbers (LIVE):** `llm-smoke`: haiku 1.1 s, sonnet 0.5 s, valid JSON; second run all cache hits. `search-smoke`: 10/10 pages ≥ 300 chars in 9.0 s; LinkedIn results stayed snippet-only. One live Exa call with an objective: 4 results in 2.0 s with highlights. 395 unit tests.
**Broke / learned:** `dev/env.example` had a stray latin-1 byte (a mangled `§`) that broke UTF-8 readers; fixed. The team key is shared with every coding agent on it, so agents are the real spend, not runs.
**Next:** the spike (#2) on 6 goals, then a live `npm run cli` run.

---

## Sat Dec 5, 11:30 PM — Tim: boosters (#29, #31, #30)
**Did:** "Know anyone at {org}?" (#29): a typed or spoken name is checked with 2 searches and only added (org ring, tapped at closeness 2) when a LinkedIn title with matching name + org, or a snippet sentence naming them, the org and a job word, passes `orgEvidenceOk`. LinkedIn `Connections.csv` (#31) is parsed in the browser (Notes preamble skipped); only name, company, position, connected-on and profile URL go up, and the strict schema 400s an email. Mutuals screenshot (#30): paste or upload, one vision call (`llm({ images })`, `MODEL_VISION`, never cached), names resolved against the index, B–D edges that read "mutual connection (your screenshot)". D29 makes import / screenshot evidence a labelled exception; the eval skips it instead of failing it.
**Numbers (SYNTHETIC):** 390 unit tests after merging main (+11 for the boosters). On a production build with the recorded demo run: `POST /connections` put Sam Ortiz in Maya's org ring with a "your LinkedIn connections" receipt and a glow; an email field got a 400; know-name and mutuals answered 503 (no keys on this machine).
**Broke / learned:** nothing measured live: no real export, no real screenshots, no search key, so recall, the ≥ 90% name accuracy and the ≤ 8 s know-name latency are unverified. A big employer can hold hundreds of connections; the org ring takes 15 per target.
**Next:** someone with keys runs know-name on a real colleague, and the vision prompt on 3 real screenshots.

---

## Sat Dec 5, 11:15 PM — Tim: link previews and the debug overlay (#28, #32)
**Did:** `app/c/[id]/opengraph-image.tsx` (next/og): A → B → D, the ladder's rung, "Vouched by {B}", "Bridge". Built from the target view only (`lib/og.ts`), so the token and `toB` can't reach it; `generateMetadata` adds og/twitter tags and a `metadataBase` from `PUBLIC_BASE_URL` or the request host. `components/DebugOverlay.tsx`, mounted once in `app/page.tsx`: `d` (not in a field) shows run id, `replay:`, step timings (stream vs `GET /api/run/:id`), stats, tokens per model, cache-hit rate, rejected edges.
**Numbers (synthetic demo run, `next start`, busy laptop):** OG image 1200×630 PNG ~52 kB; first request after start 1.23 s, then 0.46–0.48 s. Token absent from every meta/title for the bridge and target URLs with browser, Slackbot, Facebot/Twitterbot and Discordbot user agents. 348 unit tests (+17).
**Broke / learned:** Next 15.5 streams metadata into `<body>` for normal browsers and only puts it in `<head>` for known bots, so check previews with a bot UA. The bundled og font has no ✓ glyph (rendered as tofu), so the check is drawn with borders. Replays carry no `debug` events, so the overlay shows no tokens for them, by design (07 § Replay).
**Next:** paste a hosted card link into real iMessage / Slack (needs the HTTPS host).
📸 the preview card unfurling in Slack.

---

## Sat Dec 5, 4:30 PM — Tim (agent): photos on orbit chips (#27)
**Did:** `fetchPage` keeps the first 100 raw-DOM `<img>`s as `Page.images` (`{ src, alt, nearbyText }`, additive). `lib/photos.ts` attaches `photoUrl` only when the page text names the person in full and one image is clearly theirs (alt with the full name, else a figcaption / card text pointing at exactly one image). Group shots, galleries, logos, SVGs, tiny and hidden images never count. Step 4 attaches before `person.near` goes out; step 3 does the same for targets (centre node). New `Avatar` keeps initials underneath, so a broken image just disappears.
**Numbers (SYNTHETIC, hand-written fixture `eval/fixtures/pages/team-photos.html`, not real pages):** 22 checks, 0 wrong attachments, 0 misses. 353 unit tests.
**Broke / learned:** job titles ("Creator Partnerships Manager") look exactly like names to a capitalised-words check; needed a role-word list. Not tried on live team pages.
**Next:** a real team page or two when there are keys.

---

## Sat Dec 5, 10:00 PM — Tim: eval harness and MVP check (#25, #43)
**Did:** `npm run eval` (#25): offline by default on the fake world, `--live` for `eval/goals.json` (refuses without keys, D28). It re-runs `acceptEdge` / the org-evidence check on every stored edge against the cached page, checks hook pages, talking-point and earn-a-link links ⊆ hooks, every frozen Path Card (people = nodes, receipts are verified edges) and that the target view never carries the token or `toB`, then audits the raw model replies. Prints recognition yield, times and the demo-path check, writes `eval/reports/`. `--corrupt` overwrites a cached page and exits 1. Fixed: a reloaded Results screen now looks up the selected path's card (`GET /api/cards?runId&pathId`) and resumes polling.
**Numbers (SYNTHETIC, fake world, not live):** 10 edges re-verified, 0 blocking failures; the audit caught all 7 deliberate bad outputs (Lena Ortiz's unsupported quote, Nina Volkova, the "Milan" hook, 3× the non-hook talking-point link, the non-hook fallback step). 331 unit tests (+11). MVP gate on a production build: mock run, recorded demo replay, card vouch → Vouched → Accepted, reload keeps the card, keyless run → Error → Use cached demo: all pass.
**Broke / learned:** nothing live measured: still no keys on this machine. Hooks store no quote, so the eval can only check a hook's page was read; its quote is checked once, at extraction.
**Next:** a person with keys fills `eval/goals.json` from the spike and runs `npm run eval -- --live --goal 1` (ask first: ~280k tokens).

---

## Sat Dec 5, 8:45 PM — Tim: Path Cards (#21 #22)
**Did:** `lib/cards.ts` and the card routes: create (frozen from the snapshot, D25 via the source run), owner lookup, the public card (the token never, `toB` only with it), the multipart vouch with audio (2 MB, webm / mp4 / mpeg / ogg, saved under `DATA_DIR/audio`), Range audio, and accept. `/c/[id]`: the bridge view (ask, path with receipts, Intro · Mention me · Advice only · Not now, the 15 s recorder, then "Now send Maya this link") and the target view (ladder stepper, path, Jordan's voice, the opener, things to talk about, Book a call), polling every 3 s until accepted.
**Numbers:** 320 unit tests (+24). In the browser on the synthetic demo replay: Create Path Card → bridge vouch at 390 px → the panel's ladder hit Vouched on its next 2 s poll; Book a call → Accepted in both tabs and both stopped polling.
**Broke / learned:** Next's route handlers drop `Content-Length` (it sends 206 with chunked encoding); the `Content-Range` header is intact. Whether iOS Safari plays that still needs a real phone. The 4-chip ladder overflows at 390 px, so the card uses a 4-column stepper variant. A card made from a replay is stored against its source run, so the live run and all its replays share one card and one vouch.
**Next:** host it (HTTPS) and record a real vouch on an iPhone and an Android phone.
📸 the bridge's phone: tap Intro, record, then the share step; the laptop's ladder climbs to Vouched.

---

## Sat Dec 5, 6:30 PM — paths, writing and replay (#15 #16 #17 #23)
**Did:** voice notes parsed in the background on tap, ranking with the late initials merge, a why per path (template on failure), hooks prefetched inside the orbit queue and quote-checked, messages and things to talk about per path with the proper-noun check and `POST /api/messages`, the earn-a-link plan, and replay: `auto` replays the newest completed live run for the same profile and goal (pinned first), phase 2 replays when the taps match, `POST /api/run/:id/pin`, `GET /api/demo/:label`. `scripts/record-demo.ts` records a **synthetic** run from the fake world and pins it as `demo`, so `/?demo=demo` replays offline.
**Numbers:** 296 unit tests, all on fakes. The worked example reproduces 0.86 / 0.62 / 0.33. The synthetic recording takes ~18 s with simulated network delays; its replay streamed phase 1 in about 5 s in the browser. Nothing was measured live: no keys on this machine.
**Broke / learned:** a replay of a replay would compress timing twice, so `findLatestCompleted` skips replays. Taps during a replay are checked against `snap.people`, so a replay seeds every person its source named before re-emitting. Without keys, `llm()` fails before it reads the cache, so a replay whose taps differ from the recording ends on the Error screen.
**Next:** record and pin a real demo run once keys exist (`npm run cli -- … --live --pin demo`).

---

## Sat Dec 5, 4:30 PM — Tim: orbit and results UI (#18 #19 #20)
**Did:** the orbit view (golden-angle slots on two ellipses, stable placement, org → linked moves, merge fade-out, accent path You → chip → target, grouped list under 900 px) and `/dev/orbit` (#18). The orbit screen: target tabs with tap dots, honesty counter with the rejected list, research feed with favicons, the know popover (Know well / a bit on keys 1 / 2, voice note, receipts, Remove / Dismiss), `SourceChip` + `lib/client/receipt.ts` (#19). The results screen: path items with a receipt per hop, the message panel (Things to talk about first, editable tabs, copy, Your voice / Generic, regenerate by tone, flagged words underlined), card panel with the live ladder and 2 s polling, and the earn-a-link plan (#20).
**Numbers:** 265 unit tests (+42). The orbit fits 22 chips (12 + 10) without overlap in the orbit area at 1440 × 900 at 110%; extra people go to "+N more". The pooled fixture (22 people) placed 20 with 0 overlapping boxes.
**Broke / learned:** wide chips (168 × 44) can't be spaced by equal angles: at the top of an ellipse neighbours collide. Slots are spaced evenly in "chip units" (max of |dx| / width, |dy| / height) and the layout with the most chips wins. Vitest needs `oxc.jsx` to compile TSX for component tests, since tsconfig keeps JSX for Next. A browser in a background pane doesn't run `requestAnimationFrame`, so popover focus-restore uses `setTimeout`.
**Next:** live run on the hosted URL once keys exist; #21 card API so the panel creates real cards.
📸 the orbit filling, then Know well drawing the path from You to Maya.

---

## Sat Dec 5, 3:00 PM — research pipeline (#11 #12 #13 #14)
**Did:** the real phase-1 steps: profile with the link-in-bio pivot and handles from URLs (#11), target spec and target discovery with LinkedIn titles and one fit call (#12), the orbit with a priority queue, page caps, org → linked upgrades and one lead round per target (#13), and "we think you know them" from A's footprint (#14). `scripts/orbit-fixtures.ts` measures the extractor on hand-labelled pages.
**Numbers:** 223 unit tests, all on fakes. A whole phase 1 over a hand-written world (6 pages) runs through the runner in about 1 s with fakes; re-running it makes 0 network calls. Nothing was measured live: no keys on this machine.
**Broke / learned:** an aborted page read (Find my path, step timeout) was cached as a 1-hour failure; fixed. The lead prompt and the fit prompt now list things in a stable order, so a re-run hits the LLM cache even when pages arrive in a different order. `eval/fixtures/pages/` only has 2 hand-written smoke pages: the 10 real pages still need picking from the spike's goals and labelling by a person.
**Next:** someone with keys runs 5 goals through `npm run cli`, then `npx tsx scripts/orbit-fixtures.ts` once real pages are labelled.

---

## Sat Dec 5, 2:30 PM — Tim: scoring, deploy config, app shell (#8 #9 #10)
**Did:** `lib/graph.ts` + `lib/score.ts` (paths from taps, scoring, `pickTop`, weakest-link labels, `ratePath`) (#8). `Dockerfile`, `railway.json`, `/dev/mic`, and the Railway steps in SETUP.md (#9). The app shell: `app/state.ts` reducer, `lib/client/api.ts` with mock mode, input screen with hold-to-talk voice, placeholder Orbit / Results, Error screen (#10).
**Numbers:** 151 unit tests. Rebuilding the worked example from the mock fixture's people and edges gives 0.857 / 0.616 / 0.329, the fixture's exact scores. On this laptop's Chromium, `/dev/mic` reports webm;codecs=opus yes, mp4 yes, ogg no (no phone tested yet).
**Broke / learned:** better-sqlite3 13 needs **Node ≥ 22**, so the Dockerfile uses `node:22-bookworm-slim`, not 20. On Windows without the VC++ toolset, `npm install` fails at better-sqlite3's node-gyp step; `npm ci --ignore-scripts` works because the package ships prebuilt binaries. `npm start`'s `${PORT:-3000}` only works in a POSIX shell (fine on Railway); on Windows run `npx next start -p <port>`. **Not deployed:** the Railway project, volume and URL still need a person with the account (SETUP.md § Hosting).
**Next:** someone with Railway access deploys and checks `/dev/mic` on two phones; #15 wires `findPaths` + `ratePath` + `pickTop` into the rank step; #18–#20 replace the placeholder screens.

---

## Sat Dec 5, 2:10 PM — backend core (#3 #4 #5 #6 #7)
**Did:** SQLite (all 5 tables, WAL) behind the kv cache, `llm()` on OpenRouter, search (Exa / Tavily / Brave) + LinkedIn titles + page reading, quote verification, the runner with stub steps and the real `/api/run*` routes, the CLI, and the people index.
**Numbers:** 119 unit tests. Stub flow: phase 1 ≈ 4 s, phase 2 ≈ 1 s; `/paths` during research stopped it at once (stream closed ~1 s after the request).
**Broke / learned:** no OpenRouter or search keys on this machine, so every live path is tested with injected fetch fakes only. **`MODEL_FAST` / `MODEL_STRONG` are still unchosen**: trying candidates on the step-2 prompt needs a key. The 05 `parseLinkedInTitle` code returns `{ name: "Glow Recipe" }` for a company title, so a bare "Name | LinkedIn" title is now accepted only with a `/in/` URL. The fuzzy quote rule tolerates one changed token in a 10+ token quote; `acceptEdge`'s name check is what rejects a changed name.
**Next:** someone with keys runs `npx tsx scripts/llm-smoke.ts` (twice) and `npx tsx scripts/search-smoke.ts`, and picks the two models.

---

## Sat Dec 5, 1:10 PM — Tim: scaffold (#1)
**Did:** Next.js 15 app at the repo root with the full contracts (`lib/types.ts`, `lib/events.ts`), zod schemas, lazy env, in-memory cache, registry, SSE helpers, step contract and test ctx, plus mock streams for phase 1, phase 2 and the demo card (#1).
**Numbers:** 29 unit tests. Phase-1 fixture: 67 events, 25 `person.near` (7 org ring), `research.done` at 61 s. Phase 2 reproduces the 05 worked example (0.86 / 0.62 / 0.33).
**Broke / learned:** `npm i -D typescript` now installs TypeScript 7; Next 15 expects 5, so it's pinned to `^5`. `lib/schemas.ts` fails to compile if a zod schema drifts from the TS contracts. `next dev` overwrites the `next build` output in `.next`, so build again before `npm start`.
**Next:** #2 spike harness; #10 once this merges.

---

## Sat Dec 5, 10:30 AM — spec v3 and issues

**Did:**
- Two critical review passes on the plan ([plan-compare.html](plan-compare.html) has the first one). Moved to the **v3 recognition flow**: research the target's side, stream the people around them, and let the user tap who they know (D14–D27 in DECISIONS.md).
- Rewrote `dev/docs/` for v3 and created 34 scoped GitHub issues plus a pinned tracker, grouped into milestones M1–M4.
- Hosting is now one Railway instance with a volume (Path Cards must open on phones; the mic needs HTTPS).

**Biggest open risk:** do people actually recognise anyone near their target? The spike (#2) measures it on 10 real goals by **1 PM**.

**Next:** #1 scaffold, and #2 spike in parallel. Ask the mentor for the full theme.

---

## Sat Dec 5, morning — planning

**Did:**
- Wrote the build plan and technical design (v2); exported them to markdown in `dev/docs/` (7 files + 4 diagrams).
- Resolved 13 gaps and conflicts in the original design (D1–D13).
- Set up `dev/` with AGENTS.md / CLAUDE.md, the backlog, this log, DECISIONS.md, SETUP.md and env.example.
