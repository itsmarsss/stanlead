# Sub-agent prompts: passive graph engine

Companion to [passive-graph-engine.md](passive-graph-engine.md). One prompt per workstream (1–6), plus a red-team reviewer (7). Each is self-contained: paste it into a fresh research or coding agent. All of them share the **ground rules** block below; paste it on top of whichever prompt you run.

---

## Ground rules (prepend to every prompt)

```text
You are working on Bridge (repo itsmarsss/hackaistan3.0, Next.js 15 + TypeScript + SQLite).
Bridge finds the people who can say yes to a user's goal, maps who is around them from public
pages (every link checked against a quote on the page), lets the user tap who they know, and writes
warm-intro messages plus a Path Card that a bridge person vouches on. It is for individuals and
clients reaching businesses, organisations or other private parties. It is NOT lead generation.

Read before you start:
- dev/research/passive-graph-engine.md (the report you are extending; especially § Red lines)
- dev/DECISIONS.md: D14 (recognition), D17 (LinkedIn: search titles/snippets only, never request a
  linkedin.com page), D29 (user's own data: labelled, never shown as public evidence), D30/D31
  (namesakes; people-data brokers are never a source), D33 (goal-agnostic research)
- lib/boosters.ts, lib/client/connections.ts, lib/people.ts, lib/score.ts

Hard limits (do not cross, do not design around):
1. No automated collection on Instagram, TikTok or LinkedIn: no background reading of feeds,
   profiles, follower lists, DMs or profile-visit lists; no scrolling, clicking or fetching on the
   user's behalf. A content script may read the page ONLY after an explicit user gesture
   (button, context menu, keyboard shortcut) and only the profile on screen.
2. No evasion of anti-bot, rate limits, fingerprinting or extension detection. If a design only
   works by hiding from the platform, write "out of bounds" and stop.
3. Never request a linkedin.com page from a server (D17). Never use people-data brokers (D31).
4. Raw third-party contact data (emails, phones, message bodies) never leaves the device unless
   the user explicitly shares a specific item. Hashing is pseudonymisation, not anonymisation.
5. Never send a message to a non-user without the user pressing send on that specific message.
6. Never invent a connection: every edge has a source (public quote, the user's own export, the
   user's tap, or a vouch), and its kind is labelled.

Cite sources with links. Flag anything you could not verify. Write plainly and briefly.
```

---

## 1 · MV3 extension and signal capture (developer agent)

```text
Goal: build a spike of the Bridge companion extension (Chrome, Manifest V3) in a new folder
extension/ at the repo root, plus a design note dev/research/extension-spike.md. No change to app/
or lib/ except an additive API route if step 5 needs one.

Build:
1. manifest.json: MV3, permissions ["storage", "sidePanel", "activeTab", "contextMenus",
   "scripting"]; NO static host_permissions; optional_host_permissions only for the Bridge web
   origin. No remote code. A service worker, a side panel page, one on-demand content script.
2. "Save this profile" (toolbar button, context menu, Alt+Shift+S): uses activeTab +
   chrome.scripting.executeScript to read ONLY the visible profile: display name, handle, bio
   text, links in bio, page URL and (if present on screen) a public "Shot by @x" / "with @y" /
   collab credit on the post the user has open. One read per gesture; no scrolling, no clicks,
   no fetches. Return plain data to the side panel for the user to review and edit before saving.
3. Local store: IndexedDB (via idb-keyval or a 40-line wrapper) with tables people, handles,
   notes, edges, outbox. Edges carry kind ("saved" | "tagged" | "noted" | "asked" | "vouched")
   and source ("on-screen" | "export" | "tap" | "vouch").
4. Hashing pipeline (WebCrypto, in the extension): normalise (lowercase; trim; strip "@";
   E.164 for phones; Gmail dot/plus folding only for gmail.com) -> HMAC-SHA-256 with a per-user
   secret key generated on install and kept in chrome.storage.local -> hex. Document why plain
   SHA-256 of an email or phone is reversible by dictionary attack and why the keyed hash is still
   personal data under GDPR.
5. Sync: only when the user presses "Share with Bridge" on a specific saved item, POST it (name,
   handle, public URL, the user's note) to an additive route POST /api/me/saves. No background sync.
6. Measure: content script time per gesture (target < 30 ms), zero network requests to the
   platform's own domain from the extension, memory of the service worker.
7. Write dev/research/extension-spike.md: what works, what a Chrome Web Store reviewer would see
   (permission warnings, the privacy-practices answers you would give), and what you refused to
   build and why.

Acceptance: loads unpacked in Chrome; saving a profile on instagram.com, tiktok.com and
linkedin.com/in/* works only after a user gesture; DevTools Network shows no extension requests to
those domains; a unit test covers normalisation + HMAC with known vectors.
Out of scope: Gmail, Calendar, DMs, profile-visit tracking, any background observer.
```

---

## 2 · Single-player day-one utility (product research agent)

```text
Goal: decide which 2 single-player features get user #1 to install Bridge's extension and keep it,
for Bridge's users (individuals and clients reaching businesses, creators, collaborators; not
salespeople). Write dev/research/single-player-utility.md.

Do:
1. Survey 8-10 comparable tools (Dex, folk, Clay's extension, Streak, Superhuman, Linktree/
   Beacons media kits, Passionfroot, Collabstr, Honey for the install loop). For each: the hook,
   the permissions it asks for, pricing, and one retention mechanic. Cite store listings and docs.
2. Score these candidates on (a) value on day one with zero network, (b) graph data produced as a
   by-product, (c) permission/policy risk: 1-click profile save + notes; mini-CRM side panel with
   follow-up reminders; media-kit/rate-card parser (user uploads a PDF or opens a link-in-bio);
   contact-route finder (public booking link, agency/management email shown in bio); AI profile
   brief ("who is this, what have they worked on, what to say"), built on Bridge's existing
   hooks/talking-points code (lib/hooks.ts, prompts/messages.ts).
3. Write 3 concrete flows end to end where single-player use leaves a labelled graph edge behind
   (for example: save a photographer -> note "shot our launch" -> becomes a user->provider
   "worked with (your note)" edge; ask a friend from the side panel -> friend's 1-click answer
   becomes a vouch edge). For each flow, list the exact data stored locally vs sent to the server.
4. Recommend the day-one bundle and a 2-week usage test: what to measure (saves per week,
   notes per save, asks sent, asks answered) and the bar that says "keep going".
Constraints: no feature may require reading DMs, inboxes, profile-visit lists or follower lists.
```

---

## 3 · Identity resolution and graph data model (backend agent)

```text
Goal: a design doc dev/research/graph-model.md and a runnable prototype in scripts/graph-proto/
(not wired into the app) that answers: Postgres or Neo4j for Bridge's persistent trust graph, and
how identities merge.

Do:
1. Model: Person (canonical), Identifier (kind: handle@platform | domain | email_hmac |
   phone_hmac | url; value; verified_by), Edge (from, to, kind, weight, source, evidence_url?,
   evidence_quote?, owner_user_id, created_at, expires_at?), Vouch (edge + level + audio?).
   Map Bridge's existing types (lib/types.ts Person, Edge with evidenceVia, Know, Path Card vouch
   levels) onto it without breaking them.
2. Identity merge: port the rules in lib/people.ts (handle first, then name + org, then initials
   with exactly one fit; seeds never merge) to a persistent store. Add: identifiers are scoped to
   the owner (user A's hashed contact never merges with user B's unless both are confirmed by a
   public handle or the person themself claims the node). Write the rule for un-merging.
3. Store: implement the same 4 queries in (a) Postgres 16 with recursive CTEs (+ pgvector only if
   you find a real use: fuzzy bio/name matching) and (b) Neo4j 5 Cypher:
   - all 1st- and 2nd-degree paths from user A to anyone matching a need, ranked;
   - merge two Person nodes and re-point edges;
   - delete everything derived from one identifier (erasure);
   - the "who among my vouched contacts knows a wedding photographer in Toronto" query.
   Generate a synthetic graph (10k users, 200k people, 1M edges; no real data) and report p50/p95
   latency for 2-hop queries, plus ops cost and hosting on Railway.
4. Edge weights: implement the scheme in the report (§ Workstream 3) as a pure TS function with
   unit tests, consistent with lib/score.ts (weakest-link path score; vouch = top edge).
Recommendation must say when (if ever) Neo4j becomes worth it.
```

---

## 4 · Compounding network and viral loops (growth research agent)

```text
Goal: dev/research/growth-loops.md: how Bridge's single-player use becomes network density
without spam, with numbers where they exist.

Do:
1. Case studies with sources: LinkedIn (contact import + 2nd/3rd-degree badges + PYMK), Honey
   (extension install loop and its 2024-25 controversy), Boardy (AI superconnector, double opt-in
   intros), Calendly (every booking link is an ad), Superhuman (referral + waitlist), Clubhouse
   (contact upload and the regulator backlash). For each: the loop, the cycle time, and what
   went wrong.
2. Design the "ask a friend" loop on Bridge's Path Card: user picks a friend -> Bridge drafts the
   ask -> the USER sends it from their own email/DM (share sheet or mailto) -> friend opens a
   magic link (no account) -> answers in 1 tap (Know them / Worked with them / Recommend /
   Don't know) + optional voice -> that answer becomes an edge owned by the friend's answer.
   Specify the token (single use, 14-day expiry, scoped to one question), what the friend sees
   about how their answer is used, the "claim your profile / delete me" link, and the opt-in to
   become a user.
3. Design the "vouch from a past client" loop for providers: a provider shares a vouch link to a
   past client; the client vouches in 1 tap. Same consent rules.
4. CASL check for each loop: who is the sender, is it a commercial electronic message, does the
   referral exemption apply (cite Electronic Commerce Protection Regulations s.4), what
   identification and unsubscribe the message needs. Default: the user sends from their own
   account, Bridge sends nothing to non-users.
5. Model density: how many active users in one city + vertical before a typical search returns a
   2nd-degree path; state your assumptions.
```

---

## 5 · Privacy, compliance and store approval (policy research agent)

```text
Goal: dev/research/compliance-checklist.md: a practical checklist to ship Phase 1-2 of the report
in Canada first, with EU users possible.

Do:
1. Chrome Web Store: walk the current Program Policies (User Data, Limited Use, prominent
   disclosure and consent, single purpose, minimum permissions) and write the exact answers for
   the privacy-practices tab and the in-extension consent screen. List what would trigger
   rejection (broad host permissions, browsing-activity collection not needed for the feature,
   remote code).
2. Google APIs: if a later phase uses Gmail or Calendar, which scopes are restricted vs sensitive,
   the CASA assessment tier, cost and annual renewal, and the cheaper alternative (Calendar
   free/busy or events.readonly only; Gmail via user-forwarded threads or the "Share with Bridge"
   button instead of API scopes).
3. PIPEDA + Quebec Law 25: meaningful consent for the user's own data; the "publicly available"
   exception's limits; what OPC said in the Clearview AI findings; a privacy impact assessment
   outline (required for Quebec). Note the status of the federal reform bill.
4. GDPR (if EU users): lawful basis for storing hashed identifiers of non-users (legitimate
   interest test), Art. 14 notice and the "disproportionate effort" exemption's limits, EDPB
   Guidelines 01/2025 on pseudonymisation, the 2025 CJEU SRB judgment, household exemption limits.
5. Shadow nodes: write the lifecycle (created only from the user's own action; keyed-hash only;
   visible to that user only; never searchable by others until the person claims it or a public
   source backs it; auto-expire after 12 months without use; erasure by identifier via a public
   "remove me" page that hashes the requester's email in their browser and deletes matches).
6. CASL for every outbound email type Bridge might send.
Output a table: requirement | source | applies in phase | owner | status.
```

---

## 6 · Research sharing as a trust proxy (product + policy agent)

```text
Goal: dev/research/research-sharing.md: design and risk-check "research sharing", where one user's
saved research and notes on a third party (a photographer, an agency, a creator) work as a proxy
for their 1st-degree connections, who can ask to see it.

Do:
1. Precedents, with sources: Affinity (team relationship intelligence), folk and Clay (shared
   lists), Glean/Notion AI (answers only from what the asker may see), reference-check products
   (Crosschq, Xref: the subject consents), LinkedIn Recommendations (the subject approves before it
   shows), and the cautionary ones: Peeple, Lulu, the Tea app (2025 breach and lawsuits), "Are We
   Dating the Same Guy" defamation suits.
2. Specify the flow on Bridge's Path Card / ask-a-friend rails:
   - Discovery: the requester sees only "a friend has a note on X" and which friend, only if the
     owner set the note to "discoverable by my 1st-degree" (default OFF). No content, no rating.
   - Request: one short question; rate-limited (e.g. 5 open requests per requester per day,
     1 per (requester, subject) per 30 days).
   - Owner's choices: decline silently (the requester sees "no answer", never "declined"),
     share a 1-line summary, share a vouch level (reuse Path Card levels), or share the full note.
     Contact details from the note are never shared; the owner can include a public booking link.
   - Expiry: shared items expire (default 30 days) and can be revoked; the requester gets a view,
     not a copy (no export, no forward).
   - Follow-up: optional AI answers ONLY from the approved items, quotes them, says "not in the
     note" otherwise, and never infers contact data or private facts.
3. Map to Bridge: a new edge kind "researched / worked with (friend's note)", labelled like D29's
   own data (grey, never shown as public evidence), weighted between a tap and a vouch, and only
   usable in a path when the owner approved it.
4. Risks, rated (likelihood x impact) with guardrails: third-party privacy and data-subject access
   (a note about X is X's personal data under PIPEDA/GDPR, and X may have a right to see it);
   defamation in shared notes (structured fields over free text; "worked with / would hire again"
   instead of accusations; report and takedown); stalking (no discovery for private individuals,
   only for people acting in a professional capacity; no locations; rate limits; abuse review);
   leaking search intent (the subject is never told who asked; the owner sees a request only
   after the requester confirms; no "someone is researching you" notices without consent);
   incentives (reciprocity credits, the owner's own Path Card gets stronger, recognition).
5. Place it in the roadmap and list what to measure to know it works.
Constraints: everything in the ground rules; never reveal that a request happened without the
owner's approval; never pass raw contact data between users.
```

---

## 7 · Red-team reviewer (run last)

```text
Goal: try to break the plan in dev/research/passive-graph-engine.md. Write
dev/research/red-team.md.

For each phase of the roadmap, answer: (1) Would a Chrome Web Store reviewer reject it, and on
which policy line? (2) Could Instagram, TikTok or LinkedIn restrict a user's account for it?
(3) What would a privacy regulator (OPC, CAI Quebec, an EU DPA) object to? (4) What does a
non-user who finds themself in the graph experience, and is it creepy? (5) Where could Bridge
show an edge that is wrong (namesakes, merged identities, stale vouches), breaking its "no
invented connections" promise? Cite sources. Rank the top 5 risks and give each a fix or a cut.
```
