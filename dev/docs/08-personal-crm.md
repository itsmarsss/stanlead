# 08 · StanLead as a personal CRM (design)

Status: **accepted as D51; backend slice built** (Sun Dec 6): `/api/crm/save`, `/api/crm/people`, and a server-side, open-web-only Scout (`/api/crm/scout`) ahead of the in-browser one in § 5 (see D51 for why). The extension and the People view are separate work.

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
| **Nudges** | "Lorinda posted about PM hiring 2 days ago", "Cole moved to Lightspeed": dated, sourced, at most a few a week. Text StanLead can send them. |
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

- **Permissions:** `activeTab`, `storage`, `sidePanel`, `scripting`. Host access only to the StanLead base URL (`http://localhost:3000` in the manifest; an HTTPS deploy is requested for that one origin from Options). No `<all_urls>`, no background page, no `tabs`.
- **Save:** toolbar click or **Alt+Shift+S** opens the popup, which injects `content.js` into the active tab once. Pure extractors (`extension/src/extract.ts`, tested on saved HTML) read title, URL, og and meta tags, and the profile header on LinkedIn (name, headline, current company, the visible mutuals line), Instagram, TikTok, YouTube, X, Substack, Medium and beehiiv; anything else uses og + `h1`. The popup shows name, role, org (editable), handle, mutuals (checkboxes), **Know well / Know a bit / Want to meet** (closeness 3 / 2 / `null` + `wantToMeet`), note and tags, and the exact JSON that will be sent. Nothing leaves the browser until Save. Then "Saved · N in your network" links to `/dev/lab#people`.
- **Scout panel:** for now Scout runs on the server, not in the extension (a change from §5 below). The side panel's one button calls `POST /api/crm/scout` and shows `scout.page` / `scout.update` / `scout.nudge` / `scout.done` as a live log, under "Scout reads public pages only. It never logs in or browses social sites for you."
- **Options:** base URL, "Your StanLead link" (the owner key), and **Forget everything** (`DELETE /api/crm/people?owner=…&all=1`, confirmed in the page).
- Reading a LinkedIn tab the user already has open isn't a request to linkedin.com (rule 6): the extension never fetches a page itself.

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
- **Pace and limits:** at most one page every 5–10 seconds, at most 100 pages a session, stops on any login wall, captcha or rate-limit page, and respects `robots.txt` on the open web.
- **Transparency:** the panel lists every page visited and what was learned, and every record carries `source: "scout"` and the URL it came from.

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

Matching a CRM person to an orbit person: same profile URL or handle first, then the D43 name and org rules. Never surname-only (D35).

## 7. Identity and privacy (must come first)

- **Real accounts.** Today the owner key is a claim (issue #119): anyone typing your link sees your memory. A CRM can't ship on that. Minimum: magic-link email sign-in; the extension pairs with a one-time code from the web app.
- **Private by default.** A user's CRM is visible only to her. No cross-user graph: one user's saved people never appear in another user's runs (the PIPEDA and Facebook 2018 lesson from PR #67's research).
- **Labelled.** Everything from her own saves and imports is labelled as hers and never counted as public proof (D29). Public facts carry their receipts.
- **Forgettable.** Delete one person, one source, or everything. Export as CSV.
- **No contact import in the main path.** Still optional, still labelled.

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
