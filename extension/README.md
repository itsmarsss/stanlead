# StanLead Chrome extension

**StanLead is a chat in your browser: set up once, then just ask** (D55). Type "Get me a 20-minute chat with a PM at Shopify" or "Find casting producers at MrBeast" in the side panel; StanLead searches, reads, checks every source and answers with people, warm paths and the messages to send. **Save** stays one click from any page. Design: `dev/docs/08-personal-crm.md` §0 (the chat), §4–§5 (Save, Scout, D51–D54).

- Build: `corepack pnpm ext:build` → `extension/dist/` and `extension/stanlead-extension.zip` (it type-checks the extension first).
- Tests: `corepack pnpm exec vitest run extension` (also part of `pnpm test`). Pure parts run in Node on saved HTML in `test/fixtures/`; nothing ever loads linkedin.com.
- Headless smoke: `extension/test/smoke-chat.mjs` (usage in its header comment): screenshots the setup and the chat at 400×800, light and dark, against a running StanLead or `--mock`.
- Real-Chrome LinkedIn test (D59): `extension/test/e2e-li-sync.mjs` (usage in its header comment) builds nothing itself; build the test copy with `STANLEAD_TEST_LI_ORIGIN=http://localhost:47123 node extension/build.mjs` (into `extension/dist-test/`, never `dist/` or the zip), and it runs the sync (or `--index`) in a headed Chrome for Testing against `extension/test/li-fixture.mjs`, a local copy of the connections list and people search. It never loads linkedin.com.
- Look: `static/tokens.css` holds the web app's colour tokens (same names and values as `app/globals.css`'s run screens). **Options → Theme** (System / Light / Dark, `chrome.storage.local` key `theme`) is applied by `src/theme.ts`, loaded in every page's `<head>` before the stylesheets, as `data-theme` on `<html>`; System follows the browser's `prefers-color-scheme`, live. Every page loads it first; `styles.css` and `chat.css` use only those tokens, and `src/li-button.ts` repeats the values in its shadow root. Change a colour in the app, change it there too.

## Load it

1. `corepack pnpm ext:build` and start StanLead (`corepack pnpm dev`).
2. Open `chrome://extensions`, turn on **Developer mode**, **Load unpacked** → `extension/dist`.
3. Pin the icon, then open the side panel (click the icon → **Chat**, or Chrome's side panel menu → StanLead).

## Set up once (first open only)

The side panel walks you through three screens, then never shows them again (settings live in `chrome.storage.local`; **⋯ → Edit setup** reopens them):

1. **Your StanLead link** (the first link you gave StanLead: your GitHub, site or Stan Store; it's whose network this is), your name (optional) and the **server**. The panel finds a running StanLead itself (`GET /api/health` on what you typed, then `http://localhost:3000`); type your deploy's `https://` address if it's elsewhere.
2. **Allow StanLead to browse for you.** One click asks Chrome, once, for everything the chat will ever need: `tabs`, `tabGroups`, and read access to `https://*/*` and `http://*/*`. Nothing asks again afterwards. **Skip for now** works too: the chat still answers, and shows an **Allow** button the first time it needs to open a page.
3. **Use my LinkedIn too** (optional, off by default). Turning it on shows this once:

   > LinkedIn's terms forbid automated browsing, even in your own account. If LinkedIn acts, it's your account that's affected. StanLead only reads, never clicks Connect, Message or Follow.

**Phone login (D65):** the extension has no session; it keeps sending the link from setup as `owner`. Signed in on the web with your phone, open People → your chip → **Link your link too…** and add that same link: it becomes an alias of your phone, so the extension's saves land in your phone's network. Don't put a phone number as the extension's link once that phone has signed in: the server refuses it as a typed claim.

After setup the panel has three tabs. **Chat**; **History**: every conversation is kept in this browser per StanLead link (`chrome.storage.local`, newest 30, oldest dropped), the open one comes back when you reopen the panel, and opening an old one continues it with its own chatId and history (`src/chat/history.ts`); **People**: your Leads and Network from the same CRM routes as the app's `/people` (search, closeness, note, tags, contacted, delete), with **Full page** opening `/people` (`src/people/`).

Why broad host access, asked once (founder decision, D55): the chat opens whatever public page an answer needs (a producer's own site, a podcast page, a team page), which isn't known in advance. Asking per site interrupted every answer. The manifest still requires nothing broad: required permissions are `activeTab`, `storage`, `sidePanel`, `scripting`, `debugger` (D59, see "The debugging bar" below) and `http://localhost:3000/*`; `tabs`, `tabGroups`, `https://*/*` and `http://*/*` are optional and granted only by that one click (`BROWSE_PERMISSIONS` in `src/settings.ts`, tested against the manifest). Take it back any time in `chrome://extensions`. If you had the old Options set, your link and server carry over (you still see setup once, prefilled).

## Then just chat

- **Ask anything about people:** "Find casting producers at MrBeast", "Who do I know at Shopify?", "Get me a 20-minute chat with a PM at Shopify", "Check mutuals for my targets", "What changed in my network this week?" (the empty chat offers these).
- **It works by itself.** No missions, no Start buttons: one **Working…** row shows the current step ("Searching 'casting producers at MrBeast'", "Reading rachelmills.com", "Checking 14 mutuals on LinkedIn"); open it to see every step. The send button turns into **Stop** while it works.
- **Results are cards.** People (name, role and org, why, the quote and source link) with **Save** / **Know well** / **Know a bit** / **Dismiss**; warm paths (You → B → D, with the receipt) with **Write the messages**; messages with **Copy**; network changes (nudges). Every fact on a card comes from a page StanLead read, linked.
- **Opening the panel greets you** with what changed in your network (no click), when something did.
- The conversation is kept per StanLead link in this browser (`chrome.storage.local`, the newest 150 rows); the pencil icon (or **⋯ → New chat**) starts over.

### What the chat does in your browser (client tools)

StanLead's server does the thinking; it asks the panel to act only for these, each in a background tab inside a visible tab group named **StanLead**:

- **browse(url)**: opens one public page, reads its visible text once (title, og tags, main text ≤ 12,000 chars, ≤ 100 links), closes the tab, and sends exactly that back (`POST /api/chat/tool-result`). StanLead keeps only quotes it finds in that text.
- **linkedin_mutuals(targets)** and **linkedin_sync_connections()**, only with **Use my LinkedIn too** on (refused in the panel otherwise, and by the server): your own LinkedIn, signed in as you, in ONE LinkedIn tab, one step every 4 seconds. It opens only your connections list, your 1st-degree people search (when the list stops short of the count LinkedIn shows), a target's profile, and the "N mutual connections" people search; it only reads, scrolls, and presses LinkedIn's own **Show more results** / **Next**. It never types and never presses Connect, Message or Follow; it stops at any sign-in or security check and sends nothing from it. Mutuals go to `POST /api/run/:id/mutuals` and become labelled edges and taps ("LinkedIn mutual · from your LinkedIn"); connections go to `POST /api/crm/import`.

Every tool checks Chrome's permissions first and fails in words; closing the panel stops it.

## Save (one click, unchanged)

1. On a creator's public page (a personal site, YouTube channel, LinkedIn profile…), press **Alt+Shift+S** or click the icon.
2. The popup shows name, role, org and handle, read from this page only. Pick **Know well / Know a bit / Want to meet**, add a note; **What will be sent** shows the one record.
3. **Save** → "Saved · 12 in your network". **Chat** in the popup opens the side panel.

### The debugging bar: "StanLead started debugging this browser" (D59)

When a LinkedIn job runs (sync, mutuals, indexing), Chrome shows a bar at the top of every window: **"StanLead" started debugging this browser**. That is expected. Why: StanLead's LinkedIn tab is a background tab, and Chrome doesn't render background tabs, so LinkedIn never loads more of a list there and a script's scrolling reads only the first screen (on a local copy of the connections page, the old way read 30 of 237). So StanLead uses Chrome's DevTools protocol (`chrome.debugger`) on that ONE tab only, the one in the StanLead group, for that job only: it makes the tab render (a screenshot each step), scrolls the list with a real mouse wheel until it stops growing, and presses **Show more results** / **Next** with a real click where the button is, after checking it is that button and nothing covers it. The same rules as before: it never types and never presses Connect, Message, Follow or anything else. It detaches when the job ends, and the bar goes away.

- **Cancel** on the bar stops the job ("You stopped StanLead's browser control").
- If Chrome won't let it attach (DevTools open on that tab, another debugger), the log says so and it reads with page scripts as before, which may stop at the first screen.
- The sync now says how far it got against LinkedIn's own count: "Read 480 of ~512 connections". If the list stops short, it reads the rest from your 1st-degree people search (`network=["F"]`, page by page), the only search without keywords it may open.
- After updating, reload the extension in `chrome://extensions` (the new `debugger` permission comes with the reload of an unpacked extension).

## Your LinkedIn network (D56, with "Use my LinkedIn too" on)

StanLead keeps your LinkedIn as a graph and checks it before anything else: 1st degree (your connections), 2nd degree around what matters (who your connections know at your company, your school and each run's targets, from LinkedIn's "X, Y & N other mutual connections" line), 3rd degree only when asked. No clicks after setup:

- **When:** the first time StanLead is open here with LinkedIn on, it syncs your connections, then reads your own profile's top card and indexes your current company and school. After each run, it indexes the targets' orgs, and by name any target you aren't connected to yet. In the chat: "index my network around Waterloo". The web app's "Build my network from LinkedIn" asks for the same scan (docs/06).
- **How:** the service worker claims StanLead's jobs (`GET /api/li/jobs?claim=`) while the side panel or a StanLead app tab is open, and runs them one at a time in ONE LinkedIn tab in the StanLead group: LinkedIn's people search with the 2nd- (or 3rd+-) degree filter (`src/li-net.ts` `networkSearchUrl`), each result card read with the same one-person-per-card rule as mutuals, the insight line's names kept only as "your connection knows them" links, the page's own **Next** up to 5 pages, each page posted to `POST /api/li/ingest`. One page action every 4 s; ≤ 8 jobs a session; ≤ 60 pages a day. It stops at any sign-in or security page and sends nothing from it. The chat shows one line while it works ("Indexing your network around Shopify: 3 of 5 pages") and pauses indexing while its own LinkedIn tools run. Close StanLead and it stops.
- **The StanLead app knows it's installed:** a content script registered only on your StanLead server's address (`src/app-mark.ts`) sets `data-stanlead-extension` (version), `data-stanlead-linkedin` (on/off) and `data-stanlead-owner` (set/missing) on the app's `<html>`, and keeps a port open so jobs run while the app is open. It reads nothing on the page.
- Code: `src/li-net.ts` (urls and the card reader, tested on constructed fixtures `test/fixtures/linkedin-search-2nd.html`, `linkedin-search-3rd.html`), `src/li-index.ts` (the job runner, tested with fakes), `src/li-index-worker.ts` (the worker side).

## Older flows

Browser Scout (D52) and Smart Scout (D53) no longer have their own screens: the chat's `scout_refresh` and `web_leads` tools run them (Smart Scout's search and verification now run on the server). Their code stays (`src/scout-runner.ts`, `src/smart/`), and `smart.html` still opens if you go to it directly. Options keeps the base URL, your link, **Forget everything**, and the per-site helpers below.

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
- The chat sends, per message, one `POST /api/chat`: your link, your name (if set), the message, whether LinkedIn is on, and the last 20 turns of this conversation as text (each card as one line, e.g. "[person] Rachel Mills, Head of Casting at MrBeast"). Card buttons send one `POST /api/chat/act`; opening the panel sends one `GET /api/chat/hello`.
- Your LinkedIn network (D56) sends, per search page read: each result's name, headline, org, location, degree and profile url, and the names (and urls, when linked) on each card's mutual-connections line, in one `POST /api/li/ingest`; job progress in `POST /api/li/jobs`. Nothing else from LinkedIn.
- No required `<all_urls>`. The extension never requests a page with `fetch`; the chat and Scout open pages as tabs you can see.
