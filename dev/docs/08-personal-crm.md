# 08 · StanLead as a personal CRM (design)

Status: **the side panel is now a chat (D55, § 0); accepted as D51; backend slice built** (Sun Dec 6): `/api/crm/save`, `/api/crm/people`, and a server-side, open-web-only Scout (`/api/crm/scout`) ahead of the in-browser one in § 5 (see D51 for why). The extension and the People view are separate work.

## 0. The chat (D55): set up once, then just ask

The extension's side panel is a chat with StanLead. The founder's call: "with Stan Scout you have to add all this clicking and configuring; it should be configure once and auto work… the idea is to chat with StanLead." So there are no mission pickers, Start buttons or per-action settings any more.

**Set up once** (first open only, three screens; settings in `chrome.storage.local`, an Edit link in the panel's menu): (a) the server and **sign in with her phone** (D67: number → texted code → a session token kept in `chrome.storage.local`, sent as `Authorization: Bearer`), auto-detected by trying `/api/health`; (b) one **Allow StanLead to browse for you** button that asks Chrome for every optional permission the chat will ever use, in that one click: `tabs`, `tabGroups`, `https://*/*`, `http://*/*`; (c) an optional **Use my LinkedIn too** switch, which shows the D54 notice once. Nothing asks again.

**Then she types.** "Find casting producers at MrBeast", "Who do I know at Shopify?", "Get me a 20-minute chat with a PM at Shopify", "Check mutuals for my targets", "What changed in my network this week?". `POST /api/chat` runs a tool loop (strong model, ≤ 8 tool calls a turn, `lib/chat.ts`): it starts runs exactly as the app does, taps, ranks paths, writes messages, searches her network, refreshes it, finds leads on the web (Smart Scout's search-and-verify, D53, now on the server), and asks her browser to read pages or her LinkedIn when that's the only way. One collapsible **Working…** row shows the current step; results come as cards: people (role, org, why, source link, **Save / Know well / Know a bit / Dismiss**), paths (You → B → D with the receipt and **Write the messages**), messages (Copy), nudges. **Stop** ends the turn. The conversation is kept per owner, with **New chat**.

**It works by itself.** Opening the panel greets her with this week's changes ("Good morning, Kenny. 2 changes in your network this week.", `GET /api/chat/hello`, no model call). When a run she started finds targets and LinkedIn is on, StanLead checks her LinkedIn mutuals with the top two by itself ("Checking your LinkedIn mutuals with Leonice and Paul…"), turns them into paths and offers to write the messages.

**Rules unchanged.** Every person, path and message she sees is a card built from a tool result with its source, never from the model's text (rule 1). Mutuals from her LinkedIn are her own connections: labelled `evidenceVia: "linkedin"` edges and taps, never public proof (rule 2, D29). Web leads are people she may want to meet, never people she knows, until she says so. The routes and events: [04 § Chat](04-api-and-events.md); the extension: `extension/README.md`. The old Scout panel, Smart Scout page and LinkedIn card are gone from the visible flow; their code is what the chat's tools run.

## 1. The idea in one paragraph

StanLead today answers one question per run: "who can get me to this person?". It forgets most of what it learns, and it only knows the user's network through taps. A personal CRM turns that around: StanLead keeps a private, growing map of **who the user knows, how well, and where they stand now**, and every run starts warm. Two ways feed it: **Save** (the user clicks a button on a page they're looking at) and **Scout** (an agent in the user's own browser that tidies and enriches what they've saved, on their say-so). The recognition problem, "will she spot someone she knows in the orbit?", mostly disappears, because StanLead already knows.

## 2. Why this is the right next shape

- **It fixes the real bottleneck.** Recognition is the one unmeasured risk (PRODUCT-NOTES §8). A CRM means the orbit is checked against hundreds of known people, not one tap.
- **It compounds.** Every run, tap, vouch and save makes the next run better. That's the retention story judges and Stan care about.
- **It's on brand for Stan.** A creator's network is her business: brands she's worked with, collaborators, managers, podcast hosts. Stan Store sells her products; StanLead runs her relationships.
- **Most of it exists.** The `known_people` table (D40), memory matching, the known-names search (D49), the people index (D43), the stale check (D47) and the boosters (D29) are the CRM's engine. What's missing is capture, identity and a view.

## 3. What the user sees

| Surface | What it does |
|---|---|
| **People** (web) | Her network as a list: name, current role and org, how well she knows them (1–3), last contact, source ("you saved", "you tapped", "from your LinkedIn export"), notes. Search and filter by org, tag, closeness. |
| **Person page** | Everything StanLead knows about one person: verified public links (with receipts), recent posts (hooks), "changed jobs" alerts (D47 refit), the paths they've been on, vouches they gave. |
| **Run, warm** | Starting a goal checks the orbit against her whole network: anyone she knows glows before she taps, labelled with how she knows them. |
| **Nudges** | "Leonice posted about PM hiring 2 days ago", "Cole moved to Lightspeed": dated, sourced, at most a few a week. Text StanLead can send them. |
| **Extension: Save** | A button on any page: save this person, add closeness and a note. |
| **Extension: Scout** | A panel that shows what the agent is doing, page by page, with Pause and Stop. |

## 4. Capture mode 1: Save (manual)

The user is on a page: a LinkedIn profile, an Instagram or YouTube channel, a personal site, a conference speaker page, a podcast episode.

1. She clicks **Save to StanLead** (toolbar button or keyboard shortcut).
2. The extension reads the visible page once, with the `activeTab` permission only: title, URL, `og:` tags, the profile header, and on a LinkedIn profile the visible "N mutual connections" line.
3. A small panel shows what it read: name, role, org, handle, and any mutuals. She picks **Know well / Know a bit / Want to meet**, adds a note, and saves.
4. The extension sends that one record to `POST /api/crm/save`. Nothing else leaves the browser.

Rules: one page, one click, one record. No background reads. "Want to meet" people become **saved targets**: next run, StanLead can aim at them directly.

### Built: Save extension

`extension/` (PR `crm-extension`), Manifest V3, built with `pnpm ext:build` into `extension/dist/` (load steps in `extension/README.md`).

- **Permissions:** `activeTab`, `storage`, `sidePanel`, `scripting`. Host access only to the StanLead base URL (`http://localhost:3000` in the manifest; an HTTPS deploy is requested for that one origin from Options). No `<all_urls>`, no background page, no `tabs` (D52 adds a service worker and optional permissions, below).
- **Save:** toolbar click or **Alt+Shift+S** opens the popup, which injects `content.js` into the active tab once. Pure extractors (`extension/src/extract.ts`, tested on saved HTML) read title, URL, og and meta tags, and the profile header on LinkedIn (name, headline, current company, the visible mutuals line), Instagram, TikTok, YouTube, X, Substack, Medium and beehiiv; anything else uses og + `h1`. The popup shows name, role, org (editable), handle, mutuals (checkboxes), **Know well / Know a bit / Want to meet** (closeness 3 / 2 / `null` + `wantToMeet`), note and tags, and the exact JSON that will be sent. Nothing leaves the browser until Save. Then "Saved · N in your network" links to `/dev/lab#people`.
- **Scout panel:** at first Scout ran on the server, not in the extension (a change from §5 below; now browser Scout, D52, see the next section). The side panel's one button calls `POST /api/crm/scout` and shows `scout.page` / `scout.update` / `scout.nudge` / `scout.done` as a live log, under "Scout reads public pages only. It never logs in or browses social sites for you."
- **Options:** base URL, who is signed in and **Sign out** (D67), and **Forget everything** (`DELETE /api/crm/people?all=1`, confirmed in the page).
- Reading a LinkedIn tab the user already has open isn't a request to linkedin.com (rule 6): the extension never fetches a page itself.

### Built: browser Scout and the LinkedIn helpers (D52)

PR `browser-scout`. Scout now runs **in the user's browser** as §5 proposed; server Scout stays as a fallback in the panel ("Or let the StanLead server search the open web").

- **Permissions.** Required, unchanged: `activeTab`, `storage`, `sidePanel`, `scripting`, host `http://localhost:3000`. New: a service worker (`background.js`). **Optional**, asked only when used: `tabs` and `tabGroups` plus the exact sites in the session's queue (`*://*.site/*`), on the first **Run Scout in this browser**; `https://www.linkedin.com/*` when the LinkedIn Save button is turned on (removed again when it's turned off). `optional_host_permissions` is `https://*/*` and `http://*/*`; nothing broad is ever granted up front.
- **Site policy** (`extension/src/scout-plan.ts`). Default-allowed: the open web (personal sites, GitHub, Substack, Medium, beehiiv, YouTube channel and about pages, podcast and event pages). Default-blocked: linkedin.com, instagram.com, x.com / twitter.com, tiktok.com, facebook.com. Options has one **Allow Scout on …** toggle per blocked site; turning one on shows, once: "This site's terms forbid automated browsing; your account could be restricted. StanLead can't protect you from that."
- **The loop** (service worker, `scout-runner.ts`). The panel loads `GET /api/crm/people`, builds the queue (each person's public `urls[]` minus blocked sites; stalest person first, one page per person per round; each url once; ≤ 30), and shows it ("12 pages for 7 of your 9 saved people, on 9 sites") before anything opens. On **Start**: opens one url in a background tab inside a visible tab group **StanLead Scout**, waits for load (≤ 20 s), injects `scout-read.js` (title, og tags, the main text capped at 12,000 chars, ≤ 100 links), closes the tab, and posts `POST /api/crm/ingest`. Then waits 6–10 s (random). Stops on a login wall, captcha / bot check or rate-limit page (`detectWall`: the page's title, URL, and short pages asking to sign in), on a 429 from StanLead, at 30 pages, or on **Stop**; **Pause / Resume** between pages. Closing the panel stops it. Never runs without Start, never on a timer.
- **Log.** Every page: "Page", then "Changed" (e.g. "1 new receipt", "org: Shopify → Lightspeed"), "Nudge", "Nothing new" (with the reason when the page didn't read as theirs), "Skipped" (couldn't open) or "Stopped".
- **Server side** (`POST /api/crm/ingest`, `ingestPage` in `lib/crm-scout.ts`). The same per-page step as server Scout (`learnFromPages`), on the text sent, never fetched: the page must name them and be theirs or name their org; quotes are kept only when `verifyQuote` finds them in that text (rule 1); a LinkedIn `/in/` page she allowed is read like their own profile result (current org and headline, `job_change` when it moved); hooks give receipts and `new_post` / `job_change` nudges. Urls that `publicUrlBlockReason` blocks are refused.
- **LinkedIn Save button (opt-in).** Options: "Show a Save button on LinkedIn profiles", off by default, same warning. On: Chrome asks for `https://www.linkedin.com/*` and `registerContentScripts` adds `li-button.js` on `https://www.linkedin.com/in/*`. It places one "Save to StanLead" button by the profile's action buttons (or bottom-right) and reads nothing until clicked; a click reads the header with the popup's extractor and opens the popup's form (closeness, want to meet, note, tags, mutuals) in an in-page panel; Save goes through the service worker. Off: unregisters the script and removes the permission. LinkedIn swaps pages without reloading, so a profile reached from inside LinkedIn may need a reload to show the button.
- **All mutuals.** On LinkedIn's mutual-connections list (`/search/results/people/?facetConnectionOf=…` or `?connectionOf=…`), the popup reads every visible result card (name, headline, profile URL; hidden "LinkedIn Member" cards skipped) and whose list it is (the "Connections of: …" pill). It preselects that person among her recent saves, or asks her to pick. "Saving 10 mutuals of Leonice Cheung · page through and save again for the rest." The save is `POST /api/crm/save` with `mutuals` as `{ name, headline, url }` cards; each becomes a closeness-1 row "mutual connection shown on Leonice Cheung's page".

## 5. Capture mode 2: Scout (agent, in her browser)

Scout is an agent that runs **inside the user's own Chrome**, in a visible side panel, only when she starts it. It never logs in as anyone, never stores passwords, and never runs on a server.

**What Scout does, in order of safety:**

1. **Enrich what she saved (open web).** For each saved person, visit their public pages: personal site, Substack, YouTube about page, podcast pages, GitHub, conference pages. Read the header and recent posts, and update role, org, links and hooks. All public, no login needed. This is most of the value.
2. **Keep it fresh.** Re-check saved people weekly for job changes and new posts, and raise nudges. Uses the same open-web pages.
3. **Read her own sources she points it at.** For example her Gmail sender list or calendar attendees, only via the official Google APIs with OAuth consent, never by screen-reading. Post-hackathon, needs app verification.
4. **Logged-in social sites (LinkedIn, Instagram, X, TikTok): off by default.** These sites' terms ban automated access, including extensions acting in your own session, and enforcement bans the user's account. Scout ships with these sites blocked. If the user turns one on anyway, she sees a one-time plain warning ("LinkedIn forbids automated browsing; your account could be restricted. StanLead can't protect you from that."), Scout limits itself to pages she already saved, at human pace, and the setting is per site and revocable. For the hackathon demo, keep it off.

**How Scout runs, technically:**

- Manifest V3 extension with a side panel. The agent loop lives in the extension's service worker. It opens pages in a background tab group the user can see, reads the DOM with a content script, and closes the tab.
- The **thinking** happens on the StanLead server: the extension sends page text, and the server runs the existing extraction (`extract.ts`), verification (`acceptEdge`, D30, D35, D42) and people index (D43). The extension never calls a model directly.
- **Pace and limits:** at most one page every 5–10 seconds, at most 100 pages a session, stops on any login wall, captcha or rate-limit page, and respects `robots.txt` on the open web. (Built, D52: 6–10 s, 30 pages; it opens only pages she saved, so it doesn't crawl and doesn't read `robots.txt`.)
- **Transparency:** the panel lists every page visited and what was learned, and every record carries `source: "scout"` and the URL it came from.

## 5a. Smart Scout: a goal-driven agent in her browser (D53)

Browser Scout (D52) re-reads pages she already saved. **Smart Scout** goes looking: a model in the loop chooses each next action, like Claude in Chrome, in her own browser, visibly, only while its page (`smart.html`, opened from the side panel) is open.

**Missions** (she picks one):

- **Enrich my people:** for each saved person, stalest first: their current role and org, and one recent thing they made, said or did.
- **Find leads for a goal:** "brand partnerships leads at indie skincare brands in Toronto" → named people who can say yes, each with a source.
- **Find connections around my people:** for a saved person (or the stalest few): other people publicly connected to them (co-authors, co-hosts, co-founders, teammates on a team page, panel co-speakers), the open-web version of mutuals.

**Loop.** Per task: the start is chosen by rule (a search, or for connections the person's own saved page). Then: the extension reads the tab (url, title, visible text ≤ 8,000 chars, up to 60 visible links as text + href, no form fields) and posts it with the mission, the task and a short history to `POST /api/crm/agent-step`; the server asks the fast model for exactly one action (`open_link`, `search`, `scroll`, `back`, `record`, `done`); the extension carries it out in one tab of the "StanLead Scout" group, waits 3–6 s, and reads again. At most 10 steps a task, 3 tasks and 40 page actions a session.

**Search (D53 follow-up).** No search engine ever opens in her browser (DuckDuckGo showed the automated tab a bot check every time). A search step posts `{ search: query }` instead of an observation; the server runs StanLead's own `search(query, 8)` (cache, breaker, blocked domains and snippet-only LinkedIn, as in a run) and shows the model a results page: title "Search: {query}", text = the numbered results (title, url, snippet ≤ 700 chars), links = the result urls. The reply carries that page; the extension logs "Searched 'X': N results", and the model's next `open_link` opens a result in the Scout tab. LinkedIn results stay snippets: the extension opens a linkedin.com url only when she allowed LinkedIn in Options. `back` from a result returns to the results (the server re-runs the search from its cache); `scroll` on a results page is refused.

**Guardrails.**

- It only follows links (searches run on StanLead's server). It never types into a page, never logs in, and never opens anything that submits, buys, follows, connects, messages or likes: `refusedLink` (`lib/agent-guard.ts`) hides such links from the model on the server, and the extension refuses them again whatever the model says (by link text, and by `/login|signin|auth|checkout|follow|connect|message…/` path segments).
- Site policy is D52's: open web by default; LinkedIn, Instagram, X, TikTok and Facebook blocked unless she allowed one in Options. A redirect that lands on a blocked site is left without reading it.
- It stops at a login wall, captcha or rate-limit page (browser Scout's `detectWall`) and on a 429 from StanLead, and sends nothing from that page.
- Permissions: `tabs`, `tabGroups` and the first sites (no search engine) are asked for in the Start click; each new site after that is asked for in the page (Allow / Skip), or she ticks "any site, for this session only", which is given back when the session ends.

**Verification (rule 1).** A `record` action carries findings `{ kind, name, otherName?, org?, title?, quote }`. The server keeps one only when its quote is verbatim in the text her browser sent and the person is named in full beside it (`nameNearQuote`: findName forms, never a bare surname); a connection must pass `acceptEdge` on both names. On a results page the same checks run on the page text, and then on one result's own block (title, url, snippet): the finding's evidence url is that result's url, and a quote that only works across two results is dropped. Everything else is dropped and counted ("N findings verified · M dropped").

**What is stored.** Role and post findings go through `ingestPage` (receipts, `new_post` / `job_change` nudges) plus the quote as a `via: "smart"` receipt (from a results page: only the receipt, `via: "smart-search"`, at the result's url). A lead or connection found only in a snippet is stored the same way with the result's url as its evidence url and `via: "smart-search"`. A lead becomes a `wantToMeet` row with `source: "smart"` and `suggested: true`: never a closeness, so it never glows in a run (rule 2), and it isn't added to a run's named targets until she saves it. A connection stores the quote on both people and the new person as a `suggested` row noted "publicly connected to {name}". In `smart.html` each lead and connection has **Save** (as want to meet, know a bit or know well, through `POST /api/crm/save`, which clears `suggested`) and **Dismiss** (forgets the row).

## 5c. Her LinkedIn graph: StanLead's search net (D56)

D54 let StanLead read her own LinkedIn in her browser (opt-in, read-only, her account's risk, which she was told). D56 keeps what it reads as a graph, per owner, and searches it first.

**Three rings.**

- **1st degree, everywhere:** her connections list (the existing sync, `POST /api/crm/import`, now also writes `li_people` degree 1).
- **2nd degree, around what matters:** LinkedIn's people search for a keyword (an org, a school or a name) with the 2nd-degree network filter (`network=["S"]`). Each result card is read with the D54 fix's rule (one person per card: the title only); the card's "Ana de la Cruz, Cole Atkinson & 12 other mutual connections" line is read too, but only as `li_links(via: "shared")` from that person to the named connections, never as results. Up to 5 pages per keyword with the page's own Next.
- **3rd degree, on demand:** the same search with `network=["O"]`, stored with no links; only when she asks (`index_network(keyword, 3)`) or when a run's target isn't 1st/2nd (one page after a name search at 2nd degree missed them).

**What gets read, by itself (LinkedIn on, no clicks after setup).** At onboarding: the connections sync, then her own top card (`/in/me/`): her current company and school are indexed at 2nd degree. After each run: the first 3 targets' orgs, and by name (with the org) each target that isn't 1st/2nd yet. Anything else she asks for in the chat ("index my network around Waterloo"). The web app asks for a scan by queueing a job (`POST /api/li/jobs`); it never touches LinkedIn.

**How it runs.** Jobs wait on StanLead (`li_jobs`); her extension's service worker claims them while StanLead is open in that browser (the side panel or a StanLead app tab), one at a time, in one tab of the StanLead group, one page action every 4 s; ≤ 8 jobs a session, ≤ 60 pages a day, 5 pages per keyword (≤ 10). Each page goes to `POST /api/li/ingest` as it's read. It stops at any sign-in or security page and sends nothing from it; jobs it didn't start go back to waiting. The chat shows one quiet line while it works ("Indexing your network around Shopify: 3 of 5 pages") and pauses indexing while its own LinkedIn tools run. The server keeps it small: a keyword isn't indexed twice in a week, ≤ 20 jobs waiting and ≤ 40 a day per owner.

**What it changes.** A run looks each target up in her graph the moment it's found (by LinkedIn url, else exact name + an agreeing org). A 2nd-degree target with shared links gets its bridges right away: each bridge is her connection, so it's tapped (closeness 1, "Your LinkedIn connection") with a B–D edge "LinkedIn shows Cole Atkinson as a connection of Maya Lee" (`evidenceVia: "linkedin"`), and You → Cole → Maya is a path. A 1st-degree target is tapped as hers: "You're connected to Cole Atkinson on LinkedIn", a direct path. Her own data, labelled as such and never counted as verified (D29). In the chat, "who do I know at Glow Recipe?" is `network_lookup` before any web research.

**Privacy.** Owner-scoped tables, never matched across owners; "forget everyone" forgets the graph; the extension marks only the StanLead app's own pages (`data-stanlead-extension`) and reads nothing there.

## 6. Data model

`known_people` grows into the CRM. Changes are additive.

| Field | New? | Meaning |
|---|---|---|
| `owner_key`, `person_key`, `name`, `org`, `closeness`, `note`, `first_seen`, `last_seen` | existing | as today (D40, D43) |
| `source` | extended | `tap`, `text`, `import`, plus `save`, `scout`, `known_name` |
| `headline`, `urls[]`, `handles[]` | new | identity, so matching uses URLs and handles, not just names |
| `tags[]` | new | user's own labels: "brand", "podcast", "Waterloo" |
| `want_to_meet` | new | a saved target |
| `last_contact` | new | set when she sends a StanLead message or marks "talked" |
| `evidence[]` | new table | `{person_key, url, quote, via: save/scout/run, at}`: every public fact keeps its receipt |
| `photo_url` | new (D62) | their LinkedIn photo url, read off a LinkedIn page in her browser (also on `li_people`). The newest non-empty one wins. Her browser loads it (no referrer); the server never fetches it. LinkedIn's urls expire: a failed photo shows initials until her next sync |

Matching a CRM person to an orbit person: same profile URL or handle first, then the D43 name and org rules. Never surname-only (D35).

## 7. Identity and privacy (must come first)

- **Real accounts.** Done in D65/D67: the phone (a texted code) is the identity on the web, in the extension (bearer token) and over SMS. Links (GitHub, LinkedIn, site) are attributes of it, added under Profile on /people or right after the first sign-in; adding one merges its old typed-link network in. Still open: proving she owns a link she adds.
- **Private by default.** A user's CRM is visible only to her. No cross-user graph: one user's saved people never appear in another user's runs (the PIPEDA and Facebook 2018 lesson from PR #67's research).
- **Labelled.** Everything from her own saves and imports is labelled as hers and never counted as public proof (D29). Public facts carry their receipts.
- **Forgettable.** Delete one person, one source, or everything. Export as CSV.
- **No contact import in the main path.** Still optional, still labelled.
- **Browser Scout sends text, not browsing.** It opens only urls she saved, only after she presses Start, and sends StanLead each page's url, title, visible text and links, nothing else (no cookies, no history). Pages behind a login wall stop the session and nothing from them is sent. Social sites stay off unless she turns one on, with the warning above (D52).

## 8. How it changes a run

1. Phase 1 starts by loading her CRM: saved targets become named targets (D41 `namedTargets`), saved people become known names (D49), and anyone in an orbit who matches the CRM glows immediately with "you know them a bit · saved Dec 6".
2. Paths can start from CRM people without a tap; the CRM entry is her declaration (rule 2 holds: she said she knows them).
3. After a run, new verified facts about her CRM people (job change, recent post) are written back as evidence and nudges.

## 9. What to build, in order

**Hackathon slice (before 4 PM, if the team wants it in the demo):**
1. **Save** extension: one button, `activeTab`, reads the open page, posts to `/api/crm/save`. Works on any site.
2. `/api/crm/save` and `/api/crm/people`: store into `known_people` with the new fields, keyed by the current owner key, labelled `source: save`.
3. Runs already read `known_people` (D40), so saved people glow in the next run with no other change.
4. A minimal People list in `/dev/lab` (not Tim's app) to show the CRM growing.

Effort: one agent for the extension, one for the routes and lab view, about 2–3 hours together. Risk to the demo: low, since it's additive and runs only when used.

**After the hackathon:**
5. Accounts and pairing (closes #118 and #119); then the People and Person pages in the real UI.
6. Scout on the open web: enrich and keep fresh, with the panel and limits above.
7. Nudges over Text StanLead.
8. Official APIs with consent: Google contacts and calendar, Instagram and YouTube creator APIs.
9. Logged-in social sites in Scout: only if a lawyer and the platforms' terms allow it. Until then, blocked by default.

## 10. The demo line

"StanLead remembers everyone you know. Save someone with one click from any page, and next time you aim at a brand, the people you already know light up before you look."

Keep Scout for the "what's next" slide unless the open-web enrich is built and rehearsed. Never demo Scout on LinkedIn.

## 11. Open questions for the team

- Does the hackathon demo need Save, or is the "what's next" slide enough?
- Who owns the extension's look: Tim, or a minimal popup from the backend side?
- Which sign-in for accounts after the hackathon: magic link, or "Sign in with Stan" if Stan has an OAuth provider?
