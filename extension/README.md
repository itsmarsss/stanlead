# StanLead Chrome extension

**Save** the person on the page you're looking at to your StanLead network, and run **Scout** in your own browser to refresh your saved people from their public pages. Design: `dev/docs/08-personal-crm.md` §4–§5 (D51, D52).

- Build: `corepack pnpm ext:build` → `extension/dist/` and `extension/stanlead-extension.zip`.
- Tests: `corepack pnpm exec vitest run extension` (also part of `pnpm test`). Extractors are pure (`src/extract.ts`) and run on saved HTML in `test/fixtures/`.
- Required permissions: `activeTab`, `storage`, `sidePanel`, `scripting`, and host access to `http://localhost:3000` only; any other StanLead address (your HTTPS deploy) is asked for once, for that origin only, when you set it in Options.
- Optional permissions, asked for only when you use the feature: `tabs` + `tabGroups` + the sites in that Scout session (first **Run Scout in this browser**); for Smart Scout, `tabs` + `tabGroups` + each site it opens (no search engine: StanLead runs its searches) (asked in its page, or "any site, for this session only", given back when the session ends); `https://www.linkedin.com/*` (only while the LinkedIn Save button is on).

## Load it (5 steps)

1. Run `corepack pnpm ext:build` and start StanLead (`corepack pnpm dev`).
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `extension/dist` folder.
5. Open the extension's **Options** (right-click the StanLead icon → Options): set the base URL (`http://localhost:3000` or your HTTPS deploy) and **Your StanLead link** (the first link you gave StanLead, e.g. your GitHub or Stan Store URL). Pin the icon.

## 30-second demo

1. (0–5 s) Open a creator's public page, e.g. a personal site or YouTube channel. "I just met her at a meetup."
2. (5–15 s) Press **Alt+Shift+S**. The popup already shows her name, role, org and handle, read from this page only. Click **Know a bit**, type a note ("met at CreatorCon"), open **What will be sent** to show it's the one record and nothing else.
3. (15–20 s) **Save** → "Saved · 12 in your network". Click the link: she's in the lab's People list.
4. (20–30 s) Click **Scout** in the popup. The side panel shows the plan. Press **Run Scout in this browser** and let the log scroll while the "StanLead Scout" tab group opens and closes a tab: pages visited, what changed, nudges.

## Run Scout in your browser

1. Save a few people first (their own site, Substack, YouTube, GitHub or a podcast page is best).
2. Click **Scout** in the popup to open the side panel. It shows the plan before anything opens: "12 pages for 7 of your 9 saved people, on 9 sites", and the list of sites.
3. Press **Run Scout in this browser**. The first time, Chrome asks to let StanLead manage tabs and tab groups and to read those sites (`https://*.site/*` and `http://*.site/*` for each site, inside the manifest's optional host permissions). If you say no, or anything else stops Scout, the panel says so in red; nothing fails silently. If there's nothing to scout, the plan says why (for example, your saved people only have LinkedIn links).
4. Scout opens one page at a time in a background tab inside a tab group named **StanLead Scout**, reads the visible text, closes the tab, and sends the text to StanLead (`POST /api/crm/ingest`). The live log shows every page and what changed ("1 new receipt", "org: Shopify → Lightspeed", nudges).
5. **Pause**, **Resume** or **Stop** any time. Closing the panel stops it too.

Limits: one page every 6–10 seconds, at most 30 pages a session. It stops at any login wall, captcha or rate-limit page and sends nothing from it. It never runs unless you press Start and never runs on a timer. StanLead keeps only quotes it finds in the page text. **Or let the StanLead server search the open web** (bottom of the panel) is the old server-side Scout; nothing opens in your browser.

**Site policy.** Scout opens the open web: personal sites, GitHub, Substack, Medium, beehiiv, YouTube channel and about pages, podcast and event pages. It skips **LinkedIn, Instagram, X / Twitter, TikTok and Facebook** unless you turn one on in Options.

## Smart Scout: find leads, connections and updates (D53)

A goal-driven agent: a model picks each next step, and it browses in your own Chrome where you can watch it.

1. Save a few people first (for connections and updates), start StanLead, and open the side panel (**Scout** in the popup).
2. Click **Smart Scout: find leads, connections and updates**. It opens `smart.html` in a tab; keep it open (closing it stops the session).
3. Pick a mission: **Enrich my people** (current role and org, one recent thing each), **Find leads for a goal** (type the goal, e.g. "brand partnerships leads at indie skincare brands in Toronto"), or **Find connections around my people** (pick a person, or the stalest few). Choose 1–3 people or rounds.
4. Press **Start**. Chrome asks once for tabs, tab groups and the first sites (none for a search: StanLead runs it). Later sites are asked for in the page (**Allow** / **Skip**), unless you ticked "any site, for this session only".
5. Watch **What it's doing**: one line per step ("Searched 'casting producers at MrBeast': 8 results", "Opening rachelmills.com", "Recorded: Rachel Mills, Head of Casting & Talent at MrBeast (verified)"). **Pause**, **Resume**, **Stop** any time.
6. In **Results**, each lead and connection has its quote and source: **Save** it (want to meet, know a bit or know well) or **Dismiss** it. The counter shows "N findings verified · M dropped".

Rules: it only follows links; searches run on StanLead's server with its own search provider and come back as a results page (title, url and snippet per result), so no search engine opens in your browser. A LinkedIn result stays a snippet unless you allowed LinkedIn in Options. It never types into a page, logs in, or opens anything that submits, buys, follows, connects, messages or likes. One action every 3–6 s, at most 10 steps a task, 3 tasks and 40 page actions a session. It stops at a login wall, captcha or rate-limit page and sends nothing from it. Same site policy as Scout. Per page it sends the url, title, visible text (≤ 8,000 chars) and up to 60 visible links (text + href) in one `POST /api/crm/agent-step` (a search sends only the query); StanLead keeps a finding only when its quote is on that page, or in one result's snippet (then the result's url is its source). Leads are saved as people you want to meet and connections as "publicly connected to {name}": never as people you know until you Save them that way.

## LinkedIn helpers (opt-in)

Both are off by default. In **Options → LinkedIn and other social sites**:

- **Show a Save button on LinkedIn profiles.** Chrome asks for access to linkedin.com. Then every `linkedin.com/in/…` profile gets one "Save to StanLead" button by the profile's action buttons (or bottom-right). It reads nothing until you click it; the click opens the same form as the popup (closeness, want to meet, note, tags, mutuals) in a small panel on the page. Turning it off removes the button and gives linkedin.com access back. LinkedIn changes pages without reloading, so reload a profile if the button isn't there.
- **Allow Scout on LinkedIn / Instagram / X / TikTok / Facebook**, one toggle per site.

Turning any of these on shows this once:

> This site's terms forbid automated browsing; your account could be restricted. StanLead can't protect you from that.

**All mutuals** needs no setting: on a LinkedIn profile, click "N mutual connections", then open the popup (Alt+Shift+S) on that list. It reads every person shown on the page and whose list it is, and says "Saving 10 mutuals of {name} · page through and save again for the rest". If the person isn't one of your saves, pick them from the dropdown (save their profile first if they're not there).

## What it reads and sends

- Save reads the open tab **once, when you click**: title, URL, `og:title`, `og:description`, `og:site_name`, `meta description`, and the profile header on LinkedIn (name, headline, current company, the visible "N mutual connections" line), Instagram, TikTok, YouTube, X, Substack, Medium and beehiiv. Anything else falls back to og tags and the page's `h1`.
- Sends **one** request, `POST /api/crm/save`, only when you press Save, with exactly the JSON shown under "What will be sent". Then one `GET /api/crm/people` for the count.
- On LinkedIn's mutual-connections list, Save reads each visible result card's name, headline and profile URL, and the "Connections of: …" filter.
- Browser Scout reads, per page it opens: url, title, og tags, the main text (≤ 12,000 chars) and up to 100 links, and sends exactly that in one `POST /api/crm/ingest`. Nothing else: no cookies, history or other tabs.
- No `<all_urls>`. The extension never requests a page with `fetch`; Scout opens pages as tabs you can see.
