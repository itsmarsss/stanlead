# Passive social graph and warm-intro engine: research report

**Status:** research only (Dec 5, 2026). Nothing here is built. Sources were checked on Dec 5, 2026. Items marked *(unconfirmed)* rest on secondary sources only.
**Question:** can Bridge solve cold start with a browser extension that passively watches Instagram, TikTok, LinkedIn, Gmail and Calendar, plus a graph and identity engine that ranks service providers, creators and collaborators by network trust? What is the honest version that survives platform terms, Chrome Web Store review and privacy law?
**Agent prompts:** [passive-graph-agent-prompts.md](passive-graph-agent-prompts.md), one per workstream.

---

## Executive summary

1. **The "fly-on-the-wall" half doesn't survive contact with the rules. Cut it.**
   - Background reading of profile visits, DMs, follower lists or inbox headers breaks the terms of all three social platforms:
     - LinkedIn's User Agreement 8.2 names "browser plugins and add-ons"; Instagram bars collecting "in an automated way"; TikTok bars it "for any purpose".
   - It fails Chrome Web Store's Aug 2026 rule that collected data be **"strictly necessary"** to the extension's single purpose.
   - It is detectable: LinkedIn's page scripts probe for about 6,000 known extensions.
   - The ban lands on the **user's** account, not Bridge's.
   - **The safe replacement is "save what's on screen when I click":** `activeTab` plus a user gesture. It gives the same single-player value with no install-time host warning and no passive collection.
2. **The "shadow node" design has already been ruled on in Canada.**
   - In 2018 Canada's Privacy Commissioner (OPC) found Facebook's hashed repository of non-users' contact data, built for cross-user matching, non-compliant. Facebook deleted it ([PIPEDA-2018-003](https://www.priv.gc.ca/en/opc-actions-and-decisions/investigations/investigations-into-businesses/2018/pipeda-2018-003/)).
   - Hashing is pseudonymisation, not anonymisation (GDPR Recital 26; [FTC 2024](https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/07/no-hashing-still-doesnt-make-your-data-anonymous)), and phone hashes can be reversed by brute force.
   - Bridge can keep third-party identifiers, but only **scoped to the user who supplied them**:
     - they are keyed-hashed;
     - they are never matched across users until the person claims the node or a public source backs it;
     - they can be deleted on request.
3. **The cold-start fuel is explicit, consented edges, and Bridge already has the best one: the Path Card vouch.**
   - Grow through three explicit routes:
     - **user-sent** "ask a friend" links (the user sends them from their own email or DM, so Bridge avoids CASL sender duties);
     - 1-tap vouches from past clients;
     - the platforms' own exports, parsed in the browser.
   - Store the graph in **Postgres with recursive CTEs**: 1st/2nd-degree trust paths are 2-hop queries, and Neo4j earns its keep only far beyond Phase 3 scale.
   - **Urgent and unrelated:** LinkedIn says that from **Dec 20, 2026** the Connections export drops company, title and email ([help 50191](https://www.linkedin.com/help/linkedin/answer/50191)). Booster #31 matches on company, so it will silently weaken in 15 days.

**Recommendation:** build the **consented** graph:

- Phase 1, Save + Ask: an extension that saves on click, a side-panel mini-CRM, and user-sent asks that come back as vouches.
- Phase 2, friends' consented vouches and research shares: 2nd-degree trust from friends' consented vouches and research shares (workstream 6).
- Phase 3, optional Google Calendar: only if the data shows it's the missing signal, and only with local processing.

Each phase validates the core loop for a small cost: one save, then one ask, then one vouch, then a second user's search finds a trusted path.

---

## Contents

0. [What Bridge already has](#0-what-bridge-already-has)
1. [Workstream 1 · MV3 architecture and signal capture](#workstream-1--mv3-architecture-and-signal-capture)
2. [Workstream 2 · Single-player day-one utility](#workstream-2--single-player-day-one-utility)
3. [Workstream 3 · Identity resolution and graph model](#workstream-3--identity-resolution-and-graph-model)
4. [Workstream 4 · Compounding network and viral loops](#workstream-4--compounding-network-and-viral-loops)
5. [Workstream 5 · Privacy, compliance and store approval](#workstream-5--privacy-compliance-and-store-approval)
6. [Workstream 6 · Research sharing as a trust proxy](#workstream-6--research-sharing-as-a-trust-proxy)
7. [System architecture](#system-architecture)
8. [Feasibility and risk matrix](#feasibility-and-risk-matrix)
9. [MVP roadmap](#mvp-roadmap)
10. [Red lines](#red-lines)
11. [Conflicts with existing decisions](#conflicts-with-existing-decisions)
12. [Open questions](#open-questions)

---

## 0 · What Bridge already has

The proposal is not greenfield. Bridge already has these parts:

| Proposal needs | Bridge today | Reuse |
|---|---|---|
| Consented import of the user's own network | `Connections.csv` parsed in the browser (`lib/client/connections.ts`); only name, company, position, date and URL reach the server, and the email column is never read (D29) | The same "parse in the browser, send only what's needed" pattern for Instagram and TikTok exports |
| Reading what's on the user's screen | The mutuals screenshot booster (#30): one vision call that is never cached or stored (D29) | The extension's "save this profile" is the same idea without the screenshot step |
| Identity merging | `lib/people.ts` `PeopleIndex`: handle first, then name + org, then the "Maya L." → "Maya Lee" initial rule with exactly one fit; seeds never merge | Port the rules to a persistent store (workstream 3) |
| Edge provenance | `Edge.evidenceVia: "import" \| "screenshot"`, shown as a grey pill and never counted as public evidence (D29, D32) | Every extension-sourced edge is user-provided evidence with a label |
| Top-trust edge | The Path Card vouch: `intro` / `mention` / `advice` / `not_now` plus voice, and the consent ladder Found → Confirmed → Vouched → Accepted (D20) | The vouch is the strongest edge type, and the magic link already exists (the card token `k`) |
| Path scoring | `lib/score.ts`: score = fit × weakest link; public evidence combined by noisy-OR, capped at 0.95 | Extend it with new edge kinds rather than replacing it |
| No invented links; no brokers | `acceptEdge` / `orgEvidenceOk` (`lib/verify.ts`); `DATA_BROKERS` always blocked (D31) | Unchanged. A graph of hashed third parties must not turn Bridge into a broker |
| Goal-agnostic research | D33: the goal sets the kinds of tie | The provider search ("wedding photographer in Toronto") is a goal like any other |

**Positioning check.** "Find a wedding photographer through people I know" is client → business, which is in scope. Two directions would push Bridge toward lead generation, which it is not:
- a provider-side product that tracks who viewed or saved you;
- exports of the graph.

Keep the graph pointed at the person searching.

---

## Workstream 1 · MV3 architecture and signal capture

### 1.1 What the rules allow

| Rule | What it means for the extension |
|---|---|
| **Chrome Web Store User Data policy:** collect web browsing activity only "to the extent required for a user-facing feature" that is described prominently ([policies](https://developer.chrome.com/docs/webstore/program-policies/policies)) | Passive observation of five sites must be justified feature by feature |
| **Prominent disclosure:** shown inside the product's UI, not only in a privacy policy or the store listing, and accepted with a specific action ([User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)) | A first-run consent screen is required even for local-only processing ([user_data](https://developer.chrome.com/docs/webstore/user_data)) |
| **Aug 1, 2026 update:** collected data must be "strictly necessary to the extension's disclosed single purpose", and changes in data handling must be proactively disclosed ([2026 update](https://developer.chrome.com/blog/cws-policy-updates-2026)) | "We observe profile visits in case they become useful" fails this test |
| **Limited Use:** no ads use, no sale or transfer to data brokers, no humans reading the data without consent ([limited use](https://developer.chrome.com/docs/webstore/program-policies/limited-use)) | Bridge's model fits, as long as the graph is never sold or exported |
| **Single purpose** ([2025 update](https://developer.chrome.com/blog/cws-policy-updates-2025)) | Frame it as one purpose: "save and remember the people you might hire or work with" |
| **No remote code** ([MV3](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)) | Ship parsers with the extension; remote JSON config is fine, remote JS is not |
| **LinkedIn 8.2**: no "software, devices, scripts, robots or any other means" to scrape or copy profiles, including "browser plugins and add-ons" ([User Agreement, Nov 2025](https://www.linkedin.com/legal/user-agreement); [prohibited software](https://www.linkedin.com/help/linkedin/answer/a1341387)) | Even a one-click save on LinkedIn is, read literally, "copying" a profile (see 1.4) |
| **Instagram:** no "collecting information in an automated way without our express permission" ([Terms](https://help.instagram.com/581066165581870)); Meta's [Automated Data Collection Terms](https://www.facebook.com/legal/automated_data_collection_terms) (Oct 2024) require written permission | *Meta v. Bright Data* (Jan 2024) held that the terms don't bind **logged-out** scraping. An extension runs in the **logged-in** session, which is exactly what the terms cover ([FBM summary](https://www.fbm.com/technology/publications/major-decision-affects-law-of-scraping-and-online-data-collection-meta-platforms-v-bright-data/)) |
| **TikTok ToS 3.4:** no automated system to "scrape, crawl, export or otherwise extract any data … for any purpose" ([ToS, Jul 2026](https://www.tiktok.com/legal/page/us/terms-of-service/en)) | Same position as Instagram |

**Enforcement is real and recent:**
- **LinkedIn:**
  - *hiQ* ended in a breach-of-contract finding and a permanent injunction ([Proskauer, Dec 2022](https://newmedialaw.proskauer.com/2022/12/08/hiq-and-linkedin-reach-proposed-settlement-in-landmark-scraping-case/)).
  - Proxycurl shut down in July 2025 after LinkedIn sued ([LinkedIn](https://news.linkedin.com/2025/LinkedInWinsLegalBattleToProtectMemberData)).
  - The ProAPIs case settled in Feb 2026 ([Bloomberg Law](https://news.bloomberglaw.com/artificial-intelligence/linkedin-strikes-deal-to-settle-scraping-battle-with-startup)).
  - Apollo.io's and Seamless.ai's LinkedIn pages vanished in March 2025; press tied it to their extensions *(unconfirmed)* ([MarTech](https://martech.org/a-pair-of-lead-gen-providers-have-disappeared-from-linkedin/)).
  - In April 2026, researchers confirmed that LinkedIn scripts probe for about 6,236 extensions ([BleepingComputer](https://www.bleepingcomputer.com/news/security/linkedin-secretely-scans-for-6-000-plus-chrome-extensions-collects-data)).
- **Meta:** Meta v. Voyager Labs ended in an injunction and data deletion ([MediaPost](https://www.mediapost.com/publications/article/401661/analytics-company-voyager-labs-settles-scraping-ba.html)).
- **Chrome Web Store:** it removed Urban VPN's "Featured" extensions after they harvested AI chats (Dec 2025, [The Hacker News](https://thehackernews.com/2025/12/featured-chrome-browser-extension.html)).

The lesson for Bridge: in the logged-in session, a contract claim does the damage, not the anti-hacking statute (CFAA, narrowed by *Van Buren*). The practical penalty is the platform restricting the user's account.

### 1.2 The lowest-friction compliant pattern

**On-demand, not passive.**

| Piece | Choice | Why |
|---|---|---|
| Host access | `activeTab` + `scripting`, with **no** static `host_permissions` and no `content_scripts` matches on social sites | `activeTab` grants temporary access to the current tab after a click, context-menu item or shortcut, and "displays no warning message during installation" ([activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)) |
| Optional sites | `optional_host_permissions` requested at runtime with `permissions.request()` inside a gesture ([permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions)), for example for a "show my notes when I open this profile" badge | The user opts in site by site and can revoke it |
| UI | `chrome.sidePanel` (Chrome 114+; `open()` only in response to a user action) ([sidePanel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)) | The mini-CRM lives beside the page and never injects DOM into the site, which also keeps it less fingerprintable |
| Store | IndexedDB in the service worker or the side panel, **not** the content script, which would write to the site's own storage ([storage and cookies](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies)); `chrome.storage.local` (10 MB) for settings and the key | Survives "clear browsing data"; local-first |
| Lifetime | The service worker sleeps after 30 s idle ([lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)); keep no state in globals | Nothing runs in the background anyway |
| Crypto | WebCrypto `SubtleCrypto` (HMAC-SHA-256) in the extension pages and the worker | No dependency |
| Performance | One `executeScript` per gesture that reads `document.title`, `<meta property="og:*">`, the visible header block and links. No scrolling, no clicks, no fetches, no MutationObserver | Under 30 ms per save; zero platform requests; nothing for anti-bot systems to see beyond a normal page view |

**Install-time warnings:** none for `storage`, `sidePanel`, `scripting`, `contextMenus` or `activeTab` ([permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)). That matters for conversion. Adding host permissions in a later update **disables the extension until the user accepts them**, so ask for them at runtime instead.

### 1.3 Signals: what can be read, and what can't

| Signal | Readable client-side? | Verdict |
|---|---|---|
| Visible profile on screen after a click (name, handle, bio, bio links, website, "Contact"/"Email" button text if shown) | Yes, from `og:` meta tags and the visible header | **OK on Instagram and TikTok.** On LinkedIn use the minimal form (1.4) |
| Public collab credit on the post the user has open ("Shot by @x", "with @y", Instagram's "Collab" co-author header, TikTok "@mention" in the caption) | Yes, from the caption text on screen | **OK on click.** It is a strong signal that two people worked together. Store it as the user's own evidence (D29-style, grey) unless the server can re-find it in a search snippet, as D17 allows |
| Profile visits (a passive history of whose profiles the user opened) | Yes, technically: it needs a content script or `tabs` ("Read your browsing history" warning) on every page | **Out.** It is browsing activity collected without a user-facing need (Chrome Web Store), it violates the platform terms if automated, and visits are a weak signal: curiosity is not a relationship |
| "DM started" or DM contents | Yes, technically: the DM view is in the DOM | **Out.** These are personal communications of third parties, under the strictest Chrome Web Store category ([user_data](https://developer.chrome.com/docs/webstore/user_data)), they break the terms, and the other party never consented. Alternative: the user's own export (Instagram and TikTok exports include messages) parsed locally into "you've talked to @x" **counts only**, or simply the user's tap |
| Follower and mutual lists | Only by scrolling, which is automation | **Out as automation.** The screenshot booster (#30) already covers this with an explicit user action |
| Gmail headers from the web DOM (From/To/Cc of open threads) | Yes, technically | **Out as passive.** It is personal communications, and admins can block `mail.google.com` with `runtime_blocked_hosts` ([Chrome Enterprise](https://support.google.com/chrome/a/answer/9867568)). OK as a click: "save this sender" on the open thread, reading only the sender's display name and address, and only after the click |
| Gmail via the API (`gmail.metadata`) | Yes, with OAuth | **Possible later, at a cost.** `gmail.metadata` is a **restricted** scope: verification plus a yearly CASA assessment (about $540–720 a year at the lowest tier, 4–8+ weeks *(unconfirmed)*) ([scopes](https://developers.google.com/workspace/gmail/api/auth/scopes); [restricted verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)) |
| Google Calendar attendees | Via the API: `calendar.events.readonly` is a **sensitive** scope (verification only, usually 3–5 days, no CASA) ([sensitive scopes](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)) | **Phase 3 candidate.** It's the best "we actually met" signal. Process it locally: only HMACs of attendee emails plus counts leave the device |

### 1.4 LinkedIn specifically

Bridge's D17 already chose the conservative line: the server never requests a linkedin.com page. The extension should stay just as careful.

- **Minimal LinkedIn save:** on click, read only the URL (`/in/slug`) and `document.title` ("Name - Headline | LinkedIn"), which is the same string Bridge already parses from search results with `parseLinkedInTitle`. Add the user's own note. Don't read the experience list, contact info or activity.
- **Risk:** it is still "copying" in a literal reading of 8.2, so the risk is **medium-low**, comparable to what Dex, folk and Clay's extensions do every day ([folkX](https://folk.app/folkx); [Dex](https://getdex.com/docs/integrationsandfeatures/dexextension/aboutdexextension)). Because LinkedIn detects extensions, Bridge must inject nothing into the page, expose no `web_accessible_resources` on linkedin.com, and never automate.
- **Better data source:** the export. LinkedIn's **Dec 20, 2026** change leaves Connections with names, profile URLs and dates only ([help 50191](https://www.linkedin.com/help/linkedin/answer/50191)).
  - Booster #31 then can't place connections in a target's org ring by company.
  - It can still match connection names against orbit people already found, with a weaker match.
  - It needs a fix now (see the roadmap, Phase 0).
- **EEA only:** LinkedIn's DMA Member Data Portability API needs a verified company page and LinkedIn review ([docs](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-3rd-party/)), so it doesn't help Canadian users.

### 1.5 The client-side hashing and filtering pipeline

Goal: a raw third-party email, phone or message never leaves the device. Only what the user explicitly shares does, and identifiers go out only as keyed hashes.

```text
on gesture ─► extract (title, og:*, visible header, caption)          [content script, < 30 ms]
           ─► filter: drop DM text, comment threads, follower lists,
                       anything outside the profile header / open post
           ─► classify fields: public-profile (name, handle, url, bio, links)
                               contact (email, phone)  ─► stays local, raw, encrypted
           ─► normalise identifiers
                handle  : lowercase, strip "@", platform-prefixed  "ig:janedoe"
                email   : trim, lowercase; gmail.com: drop dots + "+tag"
                phone   : E.164 via libphonenumber-js (bundled)
                domain  : eTLD+1 of bio link (bundled public-suffix list)
           ─► key: per-user 256-bit secret, generated at install, kept in
                chrome.storage.local (and optionally wrapped by a passkey)
           ─► id = HMAC-SHA-256(userKey, kind + ":" + normalised)        [WebCrypto]
           ─► IndexedDB: people{local raw + ids}, notes, edges, outbox
on "Share with Bridge" (per item, user pressed it)
           ─► send: name, public handle/url, user's note, edge kind,
                    ids (keyed) — never raw email/phone, never message text
```

Why HMAC and not plain SHA-256:
- Emails and phones are small, guessable spaces. Signal called reversing their hashes "a straightforward dictionary attack" ([Signal 2014](https://signal.org/blog/contact-discovery/)), and researchers enumerated **every** US mobile number on Signal ([NDSS 2021](https://www.ndss-symposium.org/ndss-paper/all-the-numbers-are-us-large-scale-abuse-of-contact-discovery-in-mobile-messengers/)).
- A per-user key means the server can't link user A's hash of `jane@x.com` with user B's. That is the point (see workstream 5).
- Even keyed, the hashes are **pseudonymous personal data** to whoever holds the key (GDPR Art. 4(5); [EDPB Guidelines 01/2025](https://www.edpb.europa.eu/our-work-tools/documents/public-consultations/2025/guidelines-012025-pseudonymisation_en)).
- *EDPS v SRB* (C-413/23 P, Sept 2025) says pseudonymised data may not be personal data **for a recipient** who can't re-identify. Bridge holds the key, so that doesn't help it ([Clifford Chance](https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2025/09/pseudonymized-data-after-edps-v-srb.html)).

**Cross-user matching:** only when a node becomes public (a public handle) or **claimed** (the person signs in and proves the email). Until then the node is private to its owner. If cross-user matching on emails is ever wanted, use a private set intersection protocol, in the style of Google Password Checkup ([Google](https://security.googleblog.com/2019/06/helping-organizations-do-more-without-collecting-more-data.html)), with rate limits, not a global table of hashes.

---

## Workstream 2 · Single-player day-one utility

User #1 installs for themself, not for the network. Every feature below works with zero other users and uses no passive collection.

| Hook | Day-one value | Graph by-product | Risk | Build on |
|---|---|---|---|---|
| **1-click save + notes** (side panel) | "Remember this photographer, their rate, why I liked them" | A `saved` node with public identifiers; a `noted` edge when the note says "worked with" | Low (on click) | `PeopleIndex` merge rules |
| **Mini-CRM** (lists such as "Wedding vendors", status, follow-up date) | A shortlist across Instagram, TikTok and the web in one place | List membership becomes the **need** label used for search ("wedding photographer") | Low | New, small |
| **AI profile brief** ("who is this, what have they made, what do people say, how to approach") | Saves 10 minutes of tab-hopping | None directly. Public sources it finds become `acceptEdge`-checked public edges | Low: server-side search, D17/D31 rules | `lib/hooks.ts`, `prompts/messages.ts`, `search()` |
| **Contact route + rate finder** (booking link, management email shown in the bio, "rates from" on a link-in-bio or media kit the user opens) | "How do I reach them, roughly what do they charge" | `contact_route` on the provider (public only) | Low if it reads only what the provider published; **never** enrich from brokers (D31) | Step 1 link-in-bio reader |
| **Media-kit parser** (the user drops a PDF or opens a media-kit link) | Structured audience, rates and past brands | Past-brand list → public `collaborated` edges once verified | Low | `fetchPage` + an extraction prompt |
| **Ask a friend** (from the side panel) | "Has anyone worked with @x?" sent from the user's own email or DM | The friend's answer becomes a **vouch** edge (workstream 4) | Low if the user sends it | Path Card token + vouch route |

**Three flows where single-player use produces graph data:**

1. **Shortlist → vouch.**
   - The user saves 4 wedding photographers into "Wedding · Toronto".
   - The side panel asks, "Know anyone who's used one of these?", and the user picks a friend.
   - Bridge drafts the ask. The user sends it from WhatsApp.
   - The friend opens the magic link and taps "Worked with @x: would hire again".
   - **Edges:** user → friend (`asked`, an implicit tap), and friend → @x (`vouched`, owned by the friend's answer).
2. **Collab credit → public edge.**
   - The user opens a brand post with the caption "📸 Shot by @maya.lens" and clicks Save.
   - The extension stores "@maya.lens shot for @brand" as on-screen evidence (grey).
   - The server runs a search for `"@maya.lens" "brand"`. If a snippet carries the credit, `acceptEdge` turns it into a public `collaborated` edge with a receipt. If not, the edge stays the user's own evidence.
3. **Hire → booked edge → future vouch.**
   - The user marks a saved provider as "Hired, Jun 2026" in the mini-CRM.
   - That is a `booked` edge, the user's own data, which is high trust for the user's friends' searches **only after** the user turns it into a vouch.
   - Thirty days later the extension asks: "How was @x? Vouch in one tap", which feeds workstream 4.

**Recommended day-one bundle:** save + notes + lists, the AI brief and ask-a-friend. The rate finder and media-kit parser come second, since they're only valuable in creator and wedding verticals. **Measure over 2 weeks with 20 users:** saves per user per week (bar: ≥ 5), the share of saves with a note (≥ 30%), asks sent (≥ 1 per user) and asks answered (≥ 50%).

---

## Workstream 3 · Identity resolution and graph model

### 3.1 Data model (persistent, additive to `lib/types.ts`)

```text
user(id, email_verified, created_at)
person(id, display_name, kind: individual|business, claimed_by_user_id?, created_at)
identifier(id, person_id, kind: handle|url|domain|email_hmac|phone_hmac,
           platform?, value, scope: public|owner, owner_user_id?, verified_by?)
edge(id, from_person, to_person, kind, weight, source, owner_user_id,
     evidence_url?, evidence_quote?, evidence_via?, created_at, expires_at?)
vouch(id, edge_id, level: intro|mention|advice|not_now|hire_again|worked_with,
      audio_path?, voucher_user_id?, voucher_token?, created_at, revoked_at?)
ask(id, from_user, to_contact_hmac, subject_person, token_hash, expires_at, answered_at?)
share(id, owner_user_id, item_ref, grantee_user_id, level, expires_at, revoked_at?)  -- WS6
suppression(id, identifier_hmac_global, created_at)    -- "never store me" list
```

- `scope: owner` identifiers (keyed hashes, raw contact data) are visible only to `owner_user_id`.
- Public identifiers (handles, profile URLs, domains) are shared across users. That's what lets two users' saves of `ig:maya.lens` meet without any private data.
- `suppression` uses a **global** server-side HMAC (a separate server secret) of an email or phone that the person asked never to be stored. New items are checked against it on every write.

### 3.2 Merging into one canonical provider

Port `lib/people.ts` and keep its precedence and its caution:

1. **Same public handle on the same platform** → same person. This is today's first rule.
2. **Cross-platform link published by the person**: an Instagram bio links to their site, the site links to their TikTok. That's a public, self-asserted bridge. Merge, and keep the link as `verified_by: "self-link"`.
3. **Same domain** (eTLD+1 of the website) **and** a name match → merge.
4. **Name + org** → merge only within one owner's scope. This is today's rule, but persistent merges need more proof than one run did.
5. **Initials rule** ("Maya L." → "Maya Lee"): only with exactly one fit and the same org. This is today's `finalPass`.
6. **Keyed email or phone hash**: merges within the owner's scope only. Across owners, only after the person **claims** the node (signs in with that email) or via private set intersection.
7. **Never merge two seeds or two claimed nodes automatically.** Log each merge with its rule so `unmerge(id)` can split it back. D30's namesake lesson says a wrong merge costs more than a missed one.

pgvector earns a place only for fuzzy matching of bios and display names. Treat it as a candidate generator whose output a rule above must confirm, never as a merge decision.

### 3.3 Neo4j vs Postgres

| | Postgres 16 (recursive CTE, optional pgvector) | Neo4j 5 |
|---|---|---|
| 1st/2nd-degree paths (the only depth Bridge ranks; D21 cut 2-hop intro paths) | A 2-level self-join on `edge(from_person)` with indexes. Fast at millions of edges | Native, and nicer to write |
| Merges, deletes, erasure by identifier, row-level scoping by owner | Transactions, foreign keys, row-level security: strong | Possible, but per-owner access control is weaker in Community edition |
| Ops on Railway | One managed instance, the same backups as everything else | A second database; Aura costs extra |
| Fit with the current code | SQLite → Postgres is a small step (same SQL ideas, `lib/db.ts`) | A new query language and driver |

**Decision: Postgres.** Revisit Neo4j only if Bridge needs 3+ hop queries or graph algorithms (community detection, PageRank) at a scale where CTEs measurably fail. Workstream 3's prompt asks for that benchmark on a synthetic graph (10k users, 1M edges).

### 3.4 Edge weighting: separating passive noise from trust

This extends `lib/score.ts` rather than replacing it. Every edge kind gets a **base weight**. The same rules as today then apply: weakest link along a path, noisy-OR across independent evidence for one pair, capped.

| Kind | Source | Base weight | Can it create a path? |
|---|---|---|---|
| `viewed` | (not collected: see 1.3) | n/a | n/a |
| `saved` | User saved a profile | 0.05 | **No.** It only means "you've looked at them" |
| `follows` (mutual) | Instagram or TikTok export, parsed locally | 0.25 | Only together with a tap |
| `connection` | LinkedIn export (D29 `import`) | 0.5 (today's import edge) | Glow only, as today |
| `tagged` / `collaborated` | Public collab credit, verified | `RELATION_WEIGHT.collaborated` (0.8) × recency | Yes (a B → D link) |
| `noted` | User's note "worked with" | 0.5 | Yes, for the user's own paths |
| `tap` | User tapped "know" | 0.45 / 0.7 / 1.0 by closeness | Yes (today's A → B link) |
| `messaged` / `booked` | User marked them, or Calendar (Phase 3) | 0.8 | Yes |
| `vouched` | Path Card or ask-answer vouch | intro / hire_again 1.0 · worked_with 0.9 · mention 0.8 · advice 0.5 · not_now 0 | Yes, and it's the strongest |

Rules that keep passive noise from posing as trust:

- **Passive kinds have a cap.** `saved` and `follows` can never sum above 0.3, however many there are. Repeated evidence of one kind counts once (`max`, not a sum), and only **independent kinds** combine through noisy-OR.
- **Recency:** today's `recency()` applies (1.0 under 3 years, 0.8 for 3–6, 0.6 after). A vouch older than 2 years shows "vouched in 2024" and drops to 0.8 until it is refreshed. D22's "a dormant tie isn't weaker" applies only to taps, not to vouches about a provider's current work.
- **Who owns the edge matters.** A friend's vouch about a provider counts in **your** search only if that friend is your 1st degree (you tapped them, or they answered your ask) and they set the vouch to "visible to my connections".
- **Trust score for a provider P in a search by A:** `trust(A, P) = max over paths [ min(link strengths) ]`. That's the same weakest-link rule, then multiplied by `fit(P, need)` from the existing fit prompt. Show at most two paths per provider, as `pickTop` does.

---

## Workstream 4 · Compounding network and viral loops

### 4.1 What worked elsewhere, and what bit them

| Product | Loop | Lesson for Bridge |
|---|---|---|
| **LinkedIn** degrees and People You May Know | Address-book upload → invitations → 2nd/3rd-degree badges make density visible ([help](https://www.linkedin.com/help/linkedin/answer/29)) | Density badges work. But reminder emails to non-members cost **$13M** in *Perkins v. LinkedIn* ([Fortune](https://fortune.com/2015/10/05/linkedin-class-action/)) |
| **Facebook** shadow profiles | Non-users' contacts in a hashed repository for matching | The OPC made Facebook delete it ([PIPEDA-2018-003](https://www.priv.gc.ca/en/opc-actions-and-decisions/investigations/investigations-into-businesses/2018/pipeda-2018-003/)). Ireland's DPC fined Meta €265M for contact-importer abuse ([DPC](https://dataprotection.ie/en/news-media/press-releases/data-protection-commission-announces-decision-in-facebook-data-scraping-inquiry)) |
| **Clubhouse** | Contact upload to invite | Italy's Garante fined it €2M, partly under Art. 14 for not informing non-users, and required a privacy notice link **inside** the invite ([Garante](https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/9828901)) |
| **Boardy** (Toronto) | AI superconnector by phone or WhatsApp; **double opt-in** intros ([TechCrunch](https://techcrunch.com/2024/10/24/ai-networking-startup-boardy-raises-3m-pre-seed/)) | Consent on both sides is a feature, not friction. Every intro recruits the other side |
| **Honey** | A free extension that pays off on day one → word of mouth | The Dec 2024 affiliate-cookie exposé led to a Chrome Web Store policy change within 3 months ([policy](https://developer.chrome.com/blog/cws-policy-update-affiliate-ads-2025)). Hidden behaviour in an extension gets found |
| **Superhuman** | Waitlist + referral | The 2019 read-receipt and location backlash forced it to strip tracking ([Axios](https://www.axios.com/2019/07/03/superhuman-email-app-tracking-tool-raises-privacy-alarm)). Don't surveil the people who **aren't** your user |
| **Rapportive → LinkedIn Sales Navigator for Gmail; Clearbit Connect** | A Gmail sidebar of enriched contact data | Both were shut down (2020; Apr 2025, [Clearbit](https://help.clearbit.com/hc/en-us/articles/31990018203031-Clearbit-Free-Tools-Sunset-April-30th-2025)). Enrichment-led extensions are fragile businesses |

### 4.2 The Bridge loop: ask → answer → vouch → search

```mermaid
flowchart LR
  S[User saves / searches a need] --> Q[Ask a friend: Bridge drafts]
  Q -->|user sends from own email/DM| F[Friend opens magic link<br/>no account]
  F -->|1 tap + optional voice| V[Vouch edge<br/>friend → provider]
  V --> R[User's search ranks provider by trust]
  F -->|optional| J[Friend saves own list / signs up]
  J --> S
  P[Provider shares a vouch-for-me link<br/>to past clients] --> V
```

- **The user sends; Bridge drafts.** The ask opens the user's share sheet, `mailto:` or WhatsApp with Bridge's text and a link. Bridge sends nothing to a non-user.
  - This keeps the message a personal one, from someone with a personal relationship. That's the closest fit to CASL's personal-relationship exclusion *(inference; confirm with counsel)*.
  - It also keeps Bridge from being a "sender".
- **Magic link:** a single-use, scoped token per (ask, friend), stored as a hash and expiring after 14 days. It reuses the Path Card `k` token pattern. The page shows:
  - who asked;
  - the one question;
  - a **privacy notice link** (Garante's Clubhouse lesson; GDPR Art. 14(3)(b) at the first communication);
  - "Don't ask me again" (adds the friend to `suppression`).
- **One-tap answers:** Worked with them · Would hire again · Know them, not their work · Don't know. An optional 10-second voice note reuses the vouch recorder. Answers are visible only to the asker, unless the friend ticks "let my connections see this".
- **Provider vouch link (business → past clients):** the provider sends their own link to their own past clients. A client's tap creates a client → provider `vouched` edge. The same rules apply: one link, one question, no Bridge-sent reminders.
- **Density badge:** search results show "2 friends vouched" or "via Jordan (1st)" in the style of LinkedIn's degree badges. That makes the network visible and is the reason to invite more friends.

**Density estimate (assumption, to validate):** a 2nd-degree hit for "wedding photographer in Toronto" needs roughly 150 active users in one city and vertical. That rests on each user having about 30 reachable friends, about 10% of friends having hired in a given vertical, and about 50% of asks being answered. Seed one city and one vertical (wedding and events, or creator UGC) instead of going broad.

---

## Workstream 5 · Privacy, compliance and store approval

### 5.1 Chrome Web Store

- **Single purpose (listing and dashboard):** "Save and remember people you might hire or work with, and ask friends who've worked with them."
- **Permissions:** `activeTab`, `scripting`, `storage`, `sidePanel`, `contextMenus`. Each gets a one-line justification in the privacy-practices tab ([dashboard](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)). No `tabs`, no `history`, no static host permissions.
- **Data types to declare:**
  - "Personally identifiable information" (names, handles on saved profiles);
  - "Website content" (the saved page's header);
  - "Personal communications": **no** in Phases 1–2.
  - Certify Limited Use, and put the Limited Use statement on the homepage.
- **In-product consent screen** at first run: what is read (only the page you click Save on), what stays on the device (contact details, notes until shared), what is sent (only what you share), plus an explicit "I agree" action ([FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)).
- **Account security:** the Cyberhaven hijack in Dec 2024 came through a phishing OAuth consent ([Cyberhaven](https://cyberhaven.com/blog/cyberhavens-chrome-extension-security-incident-and-what-were-doing-about-it)). Use 2FA, a group publisher account and publish review.

### 5.2 Canada (the home market): PIPEDA, Quebec Law 25, Bill C-36

- **Meaningful consent** for the user's own data ([OPC guidelines](https://www.priv.gc.ca/en/privacy-topics/privacy-for-businesses/appropriate-handling-of-personal-information/collecting-personal-information-and-consent/consent/gl_omc_201805/)). The consent screen and the "Share with Bridge" step cover it.
- **Third parties (the saved providers, the friends' contacts):**
  - "Publicly available" is a **closed list** ([SOR/2001-7](https://laws-lois.justice.gc.ca/eng/regulations/SOR-2001-7/)).
  - The Clearview AI findings held that public social media is **not** on it ([PIPEDA-2021-001](https://priv.gc.ca/en/opc-actions-and-decisions/investigations/investigations-into-businesses/2021/pipeda-2021-001)).
  - So Bridge can't lean on "it was public". Its basis is that the user collects for their own purposes, plus minimisation and owner scoping. The Facebook 2018 finding is the guide: non-user data stays in the uploader's own scope, with an opt-out store.
- **Bill C-36** (Protecting Privacy and Consumer Data Act), introduced Jun 15, 2026 and at second reading on Nov 30, 2026 ([LEGISinfo](https://www.parl.ca/legisinfo/en/bill/45-1/C-36)), would add:
  - a documented legitimate-interest exception;
  - penalties up to $10M or 3% of revenue (AMPs);
  - the rule that de-identified data is still in scope ([Gowling](https://gowlingwlg.com/en/insights-resources/articles/2026/understanding-bill-c36)).
  - Design for it now: write the legitimate-interest assessment and the privacy impact assessment (PIA).
- **Quebec Law 25:** a PIA is required for a new system that handles personal information; de-identified data is still personal information ([P-39.1](https://www.legisquebec.gouv.qc.ca/en/pdf/cs/P-39.1.pdf)). Do the PIA before launching in Quebec.

### 5.3 CASL (any email to a non-user)

| Message | Is it a commercial electronic message? | Plan |
|---|---|---|
| Ask a friend, sent by the user from their own account | Likely a personal message between people with a personal relationship *(inference)* | Default. Bridge only drafts |
| Ask a friend, sent by Bridge on the user's behalf | Likely **yes**, if it encourages joining Bridge | Allowed once under the **referral exemption**, ECPR s.4(1) ([SOR/2013-221](https://laws-lois.justice.gc.ca/eng/regulations/SOR-2013-221/page-1.html)):<br>• the **first** message only;<br>• the referrer has a relationship with both sides;<br>• it names the referrer in full and says it is sent because of the referral;<br>• it includes sender identification and an unsubscribe.<br>No reminders. Note that CASL s.9 reaches platforms that facilitate sending ([CRTC 2018-415](https://crtc.gc.ca/eng/archive/2018/2018-415.htm)) |
| Provider "vouch for me" link to past clients | The provider has an existing business relationship (implied consent, s.10(9)) | The provider sends it themself |
| Bridge emails to its own users | Express consent at sign-up | Standard |

Penalties go up to $10M per violation for organisations ([CASL](https://laws-lois.justice.gc.ca/eng/acts/E-1.6/)).

### 5.4 GDPR (if EU users arrive)

- **The household exemption doesn't cover Bridge.** It is the controller providing the means (Recital 18). An extension that collects while the user browses can make Bridge a joint controller (*Fashion ID*, C-40/17).
- **Art. 14:** inform non-users within a month or at the first communication. The magic-link page and any referral email carry the notice. The "disproportionate effort" exemption is weak once Bridge holds a contact route.
- **Lawful basis for owner-scoped non-user nodes:** legitimate interest, with a documented balancing test.
  - Minimisation: keyed hashes, no raw contact data on the server.
  - Expiry: 12 months unused.
  - A public removal page.

### 5.5 Shadow nodes: the lifecycle

1. **Created** only by the owner's own action (save, import, ask). Never by crawling.
2. **Stored** as public identifiers (handle, URL, domain) plus owner-scoped keyed hashes. Raw email and phone stay on the device.
3. **Visible** only to the owner. Not searchable by other users unless it is public (handle or URL) **and** backed by a public source or a consented vouch.
4. **Matched across users** only by public identifiers, by the person claiming the node, or by a rate-limited private set intersection (Phase 3, if ever).
5. **Expires** after 12 months without use by its owner.
6. **Removal by the person:**
   - A public "Remove me" page hashes the requester's email or phone **in their browser** with the server's global suppression key (via a blind or OPRF-style exchange, or at minimum a server-side HMAC on submit). It then deletes matching identifiers across all owners and adds a suppression entry.
   - Handles are removed on verified request (the person posts a code in their bio, or signs in with the platform where an API allows it).
7. **Access requests:** a claimed person can see the vouches **about** them, not other users' private notes. Workstream 6 covers how notes interact with access rights.

---

## Workstream 6 · Research sharing as a trust proxy

> The user's idea: someone's research on a third party (saved profiles, notes, "worked with them, great", rates, context) becomes a resource. Their 1st-degree connections can see that it exists and request it, and the owner approves what is shared. One person's research effort works as a proxy for their network, even for people who never used Bridge.

### 6.1 Why it fits Bridge

- It is the network version of workstream 2's single-player saves. Every save and note is potential trust for friends, and that gives users a reason to save carefully.
- It adds a **new edge kind between `noted` and `vouched`**: `researched` ("Jordan has notes on @maya.lens") and, when the note says so, `worked_with (friend's note)`.
  - Like D29, it is **user-provided evidence**: labelled ("from Jordan's notes"), grey, never shown as a public source, and never counted in the honesty counter.
  - It can rank a path only after the owner approves sharing it.
- It is a softer step than a vouch. The owner shares what they know without putting their name behind a recommendation. A shared note can then be **upgraded** to a Path Card vouch in one tap.

### 6.2 Precedents

| Precedent | What it shows |
|---|---|
| [Affinity](https://support.affinity.co/s/article/Relationship-intelligence) relationship intelligence | Scores relationship strength for a whole team from email and calendar **metadata** (who, how often, how recently), never content, to find the "warmest path". It works **inside one organisation** under a contract. Bridge's version runs across friends, so consent must be per item |
| [folk](https://help.folk.app/en/articles/14470925-high-level-permission) shared CRM | Contacts are private by default and shared by group, but notes are visible to everyone who can see the contact unless marked Private ([notes](https://intercom.help/folk-app/en/articles/5007332-adding-notes)). Bridge should take the opposite default: notes private, shared per item |
| [Clay](https://community.clay.com/x/support/dk4hbhlwx1mx/can-i-make-a-clay-table-private-in-my-workspace) tables | Every member sees every table. Enriched personal data triggers the Art. 14 duty to tell people where it came from. That is a lead-gen pattern Bridge should avoid |
| [Glean](https://docs.glean.com/user-guide/assistant/how-glean-accesses-info) / [Notion AI](https://www.notion.com/help/notion-ai-security-practices) | Answers only from content the asker may already open, enforced before the model sees anything ("never widens your access"). This is the model for the follow-up AI. Glean admits mirrored permissions can lag, so revocation must take effect at once |
| [LinkedIn Recommendations](https://www.linkedin.com/help/linkedin/answer/102) | The **subject** accepts, revises or dismisses a recommendation before it shows. That is the norm for anything shown widely about a person |
| Reference checks ([SkillSurvey](https://www.shrm.org/mena/topics-tools/news/talent-acquisition/assessment-technology-revitalizes-reference-checks), [Crosschq](https://www.crosschq.com/blog/setting-the-standard-with-an-employment-and-reference-check-policy)) | The candidate triggers the request; answers are structured and confidential to one recipient |
| [GLG](https://glg.com/compliance) expert network | Contractual "don't share confidential information" rules plus conflict screening. Shared notes need written terms of use, not just UI |
| [Peeple](https://techcrunch.com/2016/03/08/controversial-people-rating-app-peeple-goes-live-has-a-plan-to-profit-from-users-negative-reviews) (2015) and [Lulu](https://www.refinery29.com/2014/01/60551/brazilian-law-student-sues-lulu) (2014) | Rating people without their consent drew backlash and lawsuits. Both switched to opt-in by the subject |
| Tea app (2025) | In July 2025 about 72,000 images leaked (including ~13,000 IDs and selfies), then 1.1M DMs. About 10 class actions followed ([NPR](https://www.npr.org/2025/08/02/nx-s1-5483886/tea-app-breach-hacked-whisper-networks); [NBC](https://www.nbcnews.com/tech/social-media/10-women-sued-tea-app-photos-hacked-leaked-online-rcna222880)), and Apple pulled it in Oct 2025 ([TechCrunch](https://techcrunch.com/2025/10/22/apple-confirms-it-pulled-controversial-dating-apps-tea-and-teaonher-from-the-app-store)). A store of notes about people is a liability when it leaks |
| "Are We Dating the Same Guy" groups | Defamation suits against members mostly failed (D'Ambrosio dismissed May 2025, [NPR](https://npr.org/2024/03/11/1237398097/facebook-groups-where-women-discuss-dating-topics-are-under-fire-in-a-lawsuit)), but the authors still carried the litigation |
| [Glassdoor / Zuru](https://fortune.com/2022/07/19/glassdoor-court-order-reveal-employees-behind-anonymous-reviews/) (2022) | The platform was ordered to unmask reviewers. Anonymity on the platform doesn't protect a note's author |
| [Nextdoor](https://www.npr.org/sections/alltechconsidered/2016/08/23/490950267/social-network-nextdoor-moves-to-block-racial-profiling-online) (2016) | Structured posting forms cut profiling posts by about 75% in test markets. Form design measurably reduces bad content |

### 6.3 The request/approve flow

```mermaid
sequenceDiagram
  participant R as Requester (A)
  participant B as Bridge
  participant O as Owner (Jordan, A's 1st degree)
  R->>B: search "wedding photographer Toronto"
  B-->>R: @maya.lens · "1 friend has notes" (who, if Jordan allowed) · no content
  R->>B: Request: "How was Maya for a 150-guest wedding?"
  B-->>O: "A asked about @maya.lens" (in-app / user's own channel)
  alt Owner declines or ignores
    B-->>R: "No answer yet" (never "declined")
  else Owner shares
    O->>B: choose: 1-line summary | vouch level | full note, expiry 30 d
    B-->>R: shared item (view only), labelled "from Jordan's notes"
    R->>B: follow-up question (optional)
    B-->>R: AI answer quoting only the approved item, or "not in Jordan's note"
  end
```

- **Before approval the requester sees only that a friend has something.** They see which friend only if the owner set "discoverable by my 1st degree" (default **off**). No content, no rating, no count of notes.
- **What the owner can share:**
  - a one-line summary;
  - a vouch level (the Path Card levels plus `hire_again`);
  - the full note.
  - Contact details in the note are **never** shared; a public booking link is.
  - Notes go through a structured form first ("Worked with them? Would you hire again? Price range? What for?"), with free text optional. That reduces defamation risk and makes answers comparable.
- **Expiry and revocation:** 30 days by default. The owner can revoke at any time. The requester gets a view, not a copy: no export, no forward link. Watermark the view with the requester's name.
- **Follow-up questions:**
  - An AI may answer from the approved items only. It quotes them, and answers "not in the note" otherwise, so it uses Bridge's quote-check discipline from `acceptEdge`.
  - It never infers contact data, location or private facts. Every answer is logged for the owner to see.
- **Rate limits:** 5 open requests per requester per day; 1 per (requester, subject) per 30 days; requests only to people you have a confirmed edge with.

### 6.4 Risks, rated

| Risk | Likelihood | Impact | Guardrail |
|---|---|---|---|
| **The third party's privacy.** A note about @maya is Maya's personal information:<br>• the OPC treats **opinions about a person** as that person's personal information, and requires severing rather than refusing access ([OPC bulletin](https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/pipeda-compliance-help/pipeda-interpretation-bulletins/interpretations_05_access/); [PIPEDA-2013-004](https://www.priv.gc.ca/en/opc-actions-and-decisions/investigations/investigations-into-businesses/2013/pipeda-2013-004/));<br>• GDPR agrees (*Nowak*, [C-434/16](https://curia.europa.eu/juris/liste.jsf?num=C-434/16)).<br>So Maya could ask to see notes about her that Bridge holds. The UK's confidential-references exemption ([DPA 2018 Sch. 2 para 24](https://www.legislation.gov.uk/ukpga/2018/12/schedule/2/paragraph/24/enacted)) is narrow and probably doesn't cover casual notes *(unconfirmed)* | Medium | High | Professional-capacity subjects only (providers, businesses, creators), not private individuals. Keep unshared notes **on the owner's device**, out of Bridge's custody. Structured notes. Tell owners plainly that "shared notes may be disclosed to the person if they ask". Get counsel on severing |
| **Defamation.** Sharing a note to even one person is publication, by the **owner**. US Section 230 protects platforms, not authors (*Hassell v. Bird*, [Cal. 2018](https://law.justia.com/cases/california/supreme-court/2018/s235968.html)). Canada has no 230 equivalent ([Torys](https://www.torys.com/our-latest-thinking/publications/2021/11/risks-of-liability-emerging-for-online-platforms-in-canada)), and *Crookes v. Newton* ([2011 SCC 47](https://scc-csc.lexum.com/scc-csc/scc-csc/en/item/7963/index.do)) leaves a platform's liability after notice open. Qualified privilege protects good-faith references (*Kanak v. Riggin*, [2018 ONCA 345](https://www.mccarthy.ca/en/insights/blogs/canadian-employer-advisor/can-i-be-honest-canadian-courts-affirm-qualified-privilege-defence-to-defamatory-employment-references)), but it is untested for a friend's note about a contractor | Medium | High | Structured positive and neutral fields first (the Nextdoor lesson); no free-text accusations in shared items; report and **fast takedown on notice**; terms that make the owner responsible; keep a record of what was shared when |
| **Stalking and harassment.** Someone uses friends' notes to locate or profile a person | Low–medium | Very high | No discovery for individuals not acting professionally; never share location or contact data; rate limits; abuse reporting; a subject can block discovery via the removal page |
| **Leaking who researches whom.** The existence of a note reveals both Jordan's tie to Maya and Jordan's interest in her. Graphs have leaked sensitive ties before: Facebook's People You May Know linked a psychiatrist's patients ([Gizmodo](https://gizmodo.com/how-facebook-outs-sex-workers-1818861596)), and public Venmo friends lists exposed ties ([EFF](https://www.eff.org/deeplinks/2021/06/victory-you-can-now-make-your-venmo-friends-list-private-heres-how)) | Medium | Medium | The subject is **never** notified of requests. The owner sees a request only after A sends it. A declined request is invisible ("no answer yet"). **No bulk listing** of a friend's notes: discovery happens only per subject, inside a search. No "someone is researching you" features |
| **Incentives** (why would anyone share?) | High (low uptake) | Medium | People share recommendations for self-enhancement and social bonding (Berger, [Annual Rev. Psych. 2014](https://faculty.wharton.upenn.edu/wp-content/uploads/2016/11/WOM-Annual-Rev-of-Psych.pdf)), and 83% trust friends' recommendations ([Nielsen 2015](https://www.nielsen.com/insights/2015/global-trust-in-advertising/)). So expect owners to share vouches readily and negative notes rarely, and only privately. Levers: reciprocity ("you've had 3 answers; answer one"), standing ("Jordan is a trusted voice on wedding vendors"). No money for notes: payment turns notes into reviews and invites fraud |
| **Leak of the notes store** (the Tea app lesson) | Low | Very high | Notes stay on the owner's device until shared. Shared items are encrypted at rest. No ID documents are ever collected |

**The honest difference from the good precedents.** In LinkedIn Recommendations, Peeple's opt-in and reference checks, the **subject** consents. In this design only the **owner** does, which is the Lulu and Tea pattern. Three things keep it on the right side:
- subjects are people acting professionally;
- content stays private, one-to-one and structured;
- a provider who claims their node can see the vouches shared about them and respond.

### 6.5 Where it goes in the roadmap

- **Phase 2:** vouches and one-line summaries only, the request flow, rate limits, and the "notes may be disclosed" notice.
- **Phase 3:** full-note sharing and the AI follow-up, only after Phase 2 shows that requests get answered and no abuse reports have come in.
- **Measure:** requests per active user, approval rate, time to answer, the share of searches where a friend's research changed the pick, and abuse reports (bar: zero unresolved).

---

## System architecture

```mermaid
flowchart TB
  subgraph EXT["Browser extension (MV3) · local-first"]
    G[User gesture<br/>toolbar · context menu · shortcut] --> CS[On-demand content script<br/>activeTab: title, og:*, visible header, caption]
    CS --> FL[Filter + classify<br/>drop DMs, comments, lists]
    FL --> NM[Normalise<br/>handle · email · E.164 · eTLD+1]
    NM --> HM[HMAC-SHA-256<br/>per-user key · WebCrypto]
    HM --> IDB[(IndexedDB<br/>people · notes · edges · raw contacts)]
    IDB --> SP[Side panel<br/>mini-CRM · AI brief · Ask a friend]
    IMP[Platform exports<br/>LinkedIn CSV · IG / TikTok JSON] -->|parsed in browser| NM
    SP -->|Share with Bridge, per item| OUT[Outbox]
  end

  subgraph SRV["Bridge server (Next.js · Postgres)"]
    API["/api/me/saves · /api/asks · /api/shares"] --> IR[Identity resolver<br/>lib/people.ts rules, persistent]
    IR --> DB[(Postgres<br/>person · identifier · edge · vouch · ask · share · suppression)]
    PUB[Public research pipeline<br/>search · fetchPage · acceptEdge<br/>D17 · D30 · D31] --> IR
    DB --> TR[Trust ranker<br/>lib/score.ts: fit × weakest link]
    CAL[Google Calendar<br/>events.readonly · Phase 3<br/>processed locally] -.-> NM
  end

  subgraph WEB["Web app"]
    Q[Search a need<br/>wedding photographer, Toronto] --> TR
    TR --> RES[Results by network trust<br/>via Jordan · 2 vouches]
    RES --> ASK[Ask a friend / request notes]
    ASK -->|user sends from own channel| ML[Magic link page<br/>no account · notice · opt-out]
    ML -->|1 tap + voice| V[Vouch / Path Card]
    V --> DB
    RM[Public 'Remove me' page] --> DB
  end

  OUT --> API
  SP -. opens .-> Q
```

---

## Feasibility and risk matrix

Accuracy: how well the signal predicts real trust. Effort: engineering cost. Platform risk: the user's account or the store listing. Legal risk: privacy and anti-spam law.

| # | Signal source | Accuracy | Effort | Platform / store risk | Legal risk | Verdict |
|---|---|---|---|---|---|---|
| 1 | Explicit vouch (Path Card, ask-answer, provider vouch link) | **Very high** | Low (exists) | None | Low (user sends; notice on page) | **Phase 1 core** |
| 2 | User tap / "know anyone at" (exists) | High | None | None | Low | Keep |
| 3 | Click-to-save profile, Instagram and TikTok (`activeTab`) | Medium (intent, not a tie) | Low | Low | Low | **Phase 1** |
| 4 | Click-to-save, LinkedIn minimal (URL + title) | Medium | Low | **Medium** (8.2 literal reading; extension detection) | Low | Phase 1, minimal form only |
| 5 | Public collab credit on the open post, on click, re-verified by search | High | Low–medium | Low | Low | **Phase 1** |
| 6 | User notes, hires and lists (mini-CRM) | High for the user | Low | None | Low (own data) | **Phase 1** |
| 7 | LinkedIn `Connections.csv` (exists) | Medium; lower after Dec 20, 2026 (no company) | Low | None | Low | Keep; fix #31 now |
| 8 | Instagram "Download your information" followers/following, parsed locally | Low–medium (follows ≠ trust) | Low | None | Low–medium (third-party handles: keep owner-scoped) | Phase 2 |
| 9 | TikTok data download, parsed locally | Low | Low | None | Low–medium | Phase 2 (optional) |
| 10 | Friends' shared research and notes (workstream 6) | Medium–high | Medium | None | **Medium–high** (third-party privacy, defamation) | Phase 2 (vouch + summary) → 3 |
| 11 | Google Calendar attendees (`events.readonly`, local) | High ("we met") | Medium (sensitive scope review) | Low | Medium (attendees are third parties) | Phase 3 candidate |
| 12 | Gmail via API (`gmail.metadata`) | High | **High** (restricted scope + annual CASA) | Low | Medium | Phase 3+ only if 11 isn't enough |
| 13 | Gmail "save this sender" on click (DOM) | Medium | Low | Low–medium (admin blocks) | Low | Phase 2 |
| 14 | DMA portability APIs (LinkedIn, TikTok; EEA only) | High | High (review, verified business) | None | Low | Later, EU only |
| 15 | Passive profile-visit tracking (any platform) | **Low** | Medium | **High** (terms, detection, "strictly necessary") | Medium | **Out** |
| 16 | Reading DMs or "DM started" from the DOM | High | Medium | **High** | **High** (personal communications, third parties) | **Out** |
| 17 | Auto-reading follower or mutual lists (scroll automation) | Medium | Medium | **High** (automation) | Medium | **Out** (the screenshot booster covers it) |
| 18 | Passive Gmail header capture from the DOM | High | Medium | **High** (store: personal communications) | High | **Out** |
| 19 | Cross-user matching of hashed contact uploads (shadow profiles) | Medium | Low | Low | **High** (OPC 2018-003; Clubhouse; Meta €265M) | **Out** (owner-scoped only) |
| 20 | Anything that hides from detection, rotates accounts or mimics humans | n/a | n/a | n/a | n/a | **Out of bounds** |

---

## MVP roadmap

Minimum engineering to validate the core loop: **save → ask → vouch → a second user finds a trusted path.**

### Phase 0 · This week (≈ 1 day, current app)

- **Fix booster #31 for LinkedIn's Dec 20, 2026 export change:**
  - accept a CSV with no Company or Position columns;
  - match by name only against people already in an orbit (glow), and label it "your LinkedIn connection (no company in export)";
  - stop adding org-ring entries when the company is missing.
  - Add a test with the new header.
- Write **D34** (proposal): "a persistent, consented trust graph", lifting the hackathon cuts on accounts, OAuth and a central database for a post-hackathon track. The cuts stay in force for the hackathon build.

### Phase 1 · Save + Ask (≈ 3 weeks, 1–2 engineers)

- **Accounts:** magic-link email sign-in. Move to Postgres; SQLite remains for the research cache.
- **Extension:** `activeTab` save, side panel (lists, notes, AI brief from existing `hooks` and `messages`), local IndexedDB, keyed hashing, "Share with Bridge", consent screen. Instagram, TikTok, LinkedIn-minimal, any website.
- **Asks:** draft in Bridge, user sends, magic-link page with 1-tap answers + voice (reuse Path Card vouch UI and audio route), notice + "don't ask me again".
- **Web app:** "Search a need" over (a) the user's own saves, (b) friends' answers to the user's asks, (c) Bridge's public research (the existing pipeline with the need as the goal, D33).
- **Measure:** saves per user per week, asks per user, answer rate, and the share of searches with at least one trusted path. **Kill or continue:** fewer than 30% of asks answered within 72 h means the loop doesn't work and Phase 2 won't fix it.

### Phase 2 · Friends' trust (≈ 4–6 weeks)

- **2nd degree:** friends' vouches marked "visible to my connections" rank your results ("via Jordan").
- **Research sharing v1** (workstream 6): discoverability opt-in, the request flow, vouch or summary only, rate limits.
- **Imports:** Instagram and TikTok exports parsed in the browser (mutual follows, owner-scoped, weight 0.25).
- **Provider loop:** claim your profile, then a "vouch for me" link to past clients.
- **Compliance:** the "Remove me" page and suppression list, a Quebec PIA, the Chrome Web Store listing and review, the privacy policy.
- **Measure:** the share of searches with a 2nd-degree path in the seed city and vertical; vouches per provider.

### Phase 3 · Signals that need permissions (only if Phase 2 data says the graph is too thin)

- Google Calendar `events.readonly` with local processing (sensitive-scope verification).
- Research sharing v2: full notes and the AI follow-up from approved items only.
- Private set intersection for cross-user matching of contacts, if claim rates are low.
- Gmail metadata **only** with a business case that pays for CASA every year.

---

## Red lines

These are out of bounds in every phase. Most only work by evading platform protections or taking third parties' data without their knowledge.

1. **No passive collection on social platforms:** no background content scripts, no observers, no visit or DM logging.
2. **No automation in the user's session:** no scrolling, clicking or fetching of platform pages on the user's behalf. No hidden tabs. No server-side fetching of linkedin.com (D17).
3. **No evasion:** no fingerprint masking, account rotation, residential proxies or human mimicry. If a feature needs it, it doesn't ship.
4. **No people-data brokers or enrichment of private contact data** (D31). Contact routes come only from what the person published.
5. **No global hashed table of non-users' emails or phones** for matching (the OPC's Facebook finding).
6. **No message to a non-user that the user didn't send or explicitly approve.** No reminders.
7. **No selling, exporting or ad use of the graph** (Limited Use).
8. **No "someone researched you" exposure** in either direction without consent.

---

## Conflicts with existing decisions

| Decision | Conflict | Resolution |
|---|---|---|
| AGENTS rule 6 ("No OAuth, no contact import") and 01-plan "Cut: OAuth, account linking, central network database, login and accounts, Postgres/pgvector" | Phases 1–3 need accounts, a persistent graph and (in Phase 3) OAuth | They were **hackathon scope cuts**, not principles. A new **D34** lifts them for the post-hackathon track only. The hackathon build is unchanged |
| D17 (never request a linkedin.com page) | The extension reads a LinkedIn page the user already opened | The server still never requests it. The extension reads only the URL and title on click, the same data D17 allows from search results. Record this in D34 |
| D29 (the user's own data is labelled, never public evidence) | Extension saves, notes, imports and friends' notes are all user-provided | **No conflict, and it scales:** every new kind gets an `evidenceVia` value (`saved`, `note`, `friend_note`, `vouch`) and a grey label. Only `acceptEdge`-checked public edges are shown as verified |
| D14 (recognition, not recall or import) | A persistent graph is a form of recall | Recognition stays the main path for new goals. The graph adds what the user already said: their taps and vouches, reused across runs |
| D26 (taps only; no "don't know") | The ask flow has "Don't know" | That answer belongs to the friend, not the user's orbit. Taps are unchanged |
| D22 (dormant ties don't lower scores) | Vouch recency decay | Decay applies to claims about a provider's **current** work, not to friendships |
| AGENTS rule 2 (paths only through tapped people) | 2nd-degree via a friend's vouch | The friend is tapped (or answered the user's ask, which counts as a tap). The provider is the target. The rule holds |

---

## Open questions

1. **Vertical and city to seed:** wedding and events in Toronto, or creator UGC? Density math says pick one.
2. **Does a CASL lawyer agree** that a user-sent ask with a Bridge link is a personal message, not Bridge's commercial electronic message?
3. **Access rights vs private notes:** can Bridge keep an owner's unshared note away from the person it's about under PIPEDA access rights? Notes stored only on the owner's device likely sit outside Bridge's control, which is another reason to keep them local.
4. **Does LinkedIn treat a click-to-save of URL + title as "copying"?** No public ruling exists. Should the LinkedIn save ship at all, or rely on the CSV and search snippets alone?
5. **Instagram and TikTok export contents:** confirm against real exports which files hold followers, following and messages. Third-party guides disagree *(unconfirmed)*.
6. **Monetisation without breaking Limited Use:** subscriptions for searchers? Never charge providers for placement, which would undermine trust ranking.
7. **Claiming a node:** how does a provider prove ownership of an Instagram handle without an API? Posting a code in their bio is the usual answer.
8. **Calendar value:** is "we met" from Calendar worth sensitive-scope verification, or does Phase 2's vouch data already cover it?
