# 04 · API, types and events

Spec **v3 (recognition flow)**. A run has two kinds of streamed phase:

- **Phase 1 · research:** `POST /api/run` streams targets and the people around them, and ends with `research.done`. While it streams, the browser sends taps with `POST /api/run/:id/know` (plain JSON, not a stream).
- **Phase 2 · paths:** `POST /api/run/:id/paths` (the user pressed **Find my path**) streams ranked paths and messages, or an earn-a-link plan, and ends with `run.completed`. It can run more than once.

Every event carries `seq` (global across phases) and `t` (milliseconds since the run started), so a replay can reproduce the original timing.

## Routes

| Method + path | Body | Response | Notes |
|---|---|---|---|
| `POST /api/run` | `{ profile, goal, mode?: "auto" \| "live" \| "replay", knows?: { name, closeness?: 1 \| 2 \| 3, note? }[] }` | SSE · phase 1 | `auto` (the default) replays a cached run for the same (profile, goal, known names), otherwise runs live. `knows` (D49, optional, at most 10, each name 3–80 characters, note ≤ 1,000) is who the user already knows in this world: step 4 searches each name against every target and taps a match found with a checked link (closeness default 2, the note as its voice note); names join the run key, none keeps the old key. `replay` returns 404 if nothing is cached. `profile` is `{ name?, about?, links }` with a name or at least one link (D48): a goal plus one link is enough, and step 1 reads the name from the page. With neither, 400 "Give a name or a link" |
| `POST /api/run/:id/know` | tap / untap / dismiss (see below) | `{ ok: true }` | Allowed while `researching`, `ready` or `completed` |
| `POST /api/run/:id/know-name` | `{ dId, name }` (name 3–80 characters) | `{ ok: true, person, near, know, events } \| { ok: false, reason }` | #29 "Know anyone at {org}?". 2 searches (`"{name}" "{org}"`, `site:linkedin.com/in "{name}" "{org}"`, 7 s budget); the person is added to D's org ring and tapped (closeness 2) **only** if a LinkedIn title (name + org match) or a snippet sentence passes `orgEvidenceOk`. `events` are `person.near` / `people.merged` without `seq`, applied by the client (the phase-1 stream may be closed). 404 unknown run or target, 409 while ranking, 503 without a search key |
| `POST /api/run/:id/connections` | `{ connections: { name, company?, position?, connectedOn?, url? }[] }` (≤ 30,000, strict: any other field, e.g. an email, is a 400) | `{ ok: true, events, matched, added }` | #31. The browser parses `Connections.csv` (skipping the "Notes:" lines) and sends only these fields. Stored in `snap.connections`. Orbit people matching a connection (name + org) glow (`person.suggested`, A-side edge `evidenceVia: "import"`); connections at a target's org (≤ 15 per target) join its org ring with `orgEvidence.via: "import"` (D29). From Dec 20, 2026 LinkedIn's export drops the Company and Position columns: the parser accepts both headers, and a row with no company only glows an orbit person whose normalised full name (two or more tokens) matches exactly, labelled "your LinkedIn connection (no company in export)"; it never joins an org ring. 409 while ranking |
| `POST /api/run/:id/mutuals` | `{ dId, image }` (a base64 PNG / JPEG / WebP / GIF data URL, ≤ 4 MB of image) | `{ ok: true, platform, names, events, matched, added }` | #30. One vision call (`llm({ images })`, `MODEL_VISION`, never cached) reads `{ platform, people: { name, handle? }[] }`; the image is never written to disk and is dropped after extraction. Each name is resolved against the people index: matches glow, the rest are added; everyone gets a B–D edge `{ relation: "other", evidenceVia: "screenshot", confidence: 0.5, evidenceQuote: "Shown as a mutual connection of {D} on {platform} (your screenshot)" }` in D's linked ring and an A–B screenshot edge for the glow (D29). 404 unknown run or target, 409 while ranking, 502 unreadable, 503 without `MODEL_VISION` |
| `POST /api/run/:id/paths` | `{ focusD?: string }` | SSE · phase 2 | Stops research if it's still running, and a go-deeper pass that is running (what it found is kept). Allowed in `researching`, `ready`, `completed` |
| `POST /api/run/:id/deeper` | `{}` or `{ dId }` | SSE, ends with `deeper.done` | D50, on demand only (never part of phase 1). One bounded pass one step further out (`DEEPER_MS` = 30 s, [05 § Go deeper](05-pipeline.md#go-deeper-d50)): `deeper.started`, then ring-2 people as `person.near` / `edge.added` with `via` and `depth: 2`, then, on a `completed` run whose top paths changed, steps 6 and 7 again (`step.*`, `path.ranked`, `messages.ready`, no `run.started` / `run.completed`), then `deeper.done`. On a `ready` run it only researches; **Find my path** ranks afterwards. Rate-limited with `/paths` (`guard(req, "paths")`). Allowed in `ready` and `completed`, one pass at a time; 404 unknown run or `dId` not a target, 409 otherwise, 400 any other field |
| `GET /api/run/:id/events?after=N` | — | SSE | Re-attach after a dropped connection |
| `GET /api/run/:id` | — | `RunSnapshot` JSON | Reload, debugging |
| `POST /api/messages` | `{ runId, pathId, tone?: "casual" \| "formal", style?: "mine" \| "generic" }` | `Messages` JSON | Regenerate, or write paths 4–5 on first open |
| `POST /api/run/:id/pin` | `{ label }` | `{ ok: true }` | Pins a completed run as a demo. In production: 403 without `x-bridge-team: $TEAM_SECRET` (or an allowlisted IP) |
| `GET /api/demo/:label` | — | `{ profile, goal }` | Used by `/?demo=<label>`. The run id is not returned (it would hand out the run) |
| `POST /api/cards` | `{ runId, pathId }` | `{ id, bridgeUrl, targetUrl }` | Returns the existing card if one exists for this path on this run **or its source run** (D25) |
| `GET /api/cards?runId=…&pathId=…` | — | `{ id, bridgeUrl, targetUrl } \| 404` | Owner lookup |
| `GET /api/cards/:id` | — (`?k=<token>` for the bridge view) | `PublicCard` JSON | Never includes the token. Both views carry the `creator` media kit (D45) when the card has one |
| `POST /api/cards/:id/vouch` | `multipart/form-data`: `k`, `level`, `audio?` | `PublicCard` | Validates the token; audio ≤ 2 MB |
| `GET /api/cards/:id/audio` | — | audio bytes | Supports `Range` (Safari needs it) |
| `POST /api/cards/:id/accept` | — | `{ bookingUrl? }` | D pressed "Book a call" |
| `GET /api/health` | — | `{ ok, db, version }` | Deploy check |
| `GET /api/mock-run?phase=1\|2` | — | SSE | Streams `eval/fixtures/demo-phase{1,2}.jsonl` with their timings. Frontend dev without keys |
| `POST /api/sms/sim` | `{ from, text }` (from 1–64, text 1–1,000 characters) | `{ ok: true }` | Text StanLead (#58): a text to StanLead from the `/dev/phone` fake phone. The conversation engine (`lib/messaging/conversation.ts`, one state machine per `from`, stored in `conversations`) replies only to `from`, never to B or D. ALLOW_MOCK=1 and `MESSAGING=sim` only, else 404 |
| `GET /api/sms/sim/stream?from=` | — | SSE | The fake phone's thread for one handle: `data: { dir: "in" \| "out", text, at }` per text, the thread so far and then live. ALLOW_MOCK=1 and `MESSAGING=sim` only. Real iMessage is the next row |
| `POST /api/sms/inbound?secret=` | A BlueBubbles `new-message` webhook payload | `{ ok: true, handled, reason? }` (403 on a bad secret) | Real iMessage (#59). `secret` must equal `SMS_WEBHOOK_SECRET` (constant-time compare). Maps `data.handle.address` (or the sender in `data.chats[0].guid`), `data.text`, `data.guid`; ignores `isFromMe`, other event types, group chats and empty texts; dedupes on `guid` (`inbound_messages` table), so a webhook delivered twice gets one reply. Answers at once and hands `(from, text)` to the same conversation engine as `/api/sms/sim`; replies go out through `lib/messaging/bluebubbles.ts` (split at 600 characters, ~1 text per second per chat). The first payload it can't map is logged as a key/type shape at `LOG_LEVEL=debug`. `MESSAGING=bluebubbles` only, else 404 |
| `POST /api/sms/pingram` | A Pingram event webhook (`SMS_INBOUND`, `SMS_UNSUBSCRIBE`, `SMS_SUBSCRIBE`), signed | `{ ok: true, handled, reason? }` (401 bad signature or timestamp, 403 no secret set, 413 over 256 KB) | Real SMS (D64). Verifies `X-Pingram-Signature` against `PINGRAM_WEBHOOK_SECRET` (SDK `verify`, 5-minute tolerance), dedupes on `X-Pingram-Id`. STOP/START/HELP are answered here and stored in `sms_optouts`; other texts from a number not opted out go to the same conversation engine as `/api/sms/inbound`, keyed by the E.164 `from`. Replies go out through `lib/messaging/pingram.ts`. `MESSAGING=pingram` only, else 404 |

| `POST /api/crm/save` | `{ owner, person: { name, headline?, org?, url, handles?, mutuals?, photo? }, closeness?: 1 \| 2 \| 3 \| null, wantToMeet?, note?, tags? }` | `{ ok: true, personKey, merged }` | Personal CRM (D51). The Save extension's one record. `owner` is the user's own link or Text StanLead handle, keyed by `ownerKeyForClaim` exactly as a run keys its first link (`https://github.com/itsmarsss` → `web:github.com/itsmarsss`); a claim, not a login (#119). Matches an existing row by profile url or handle first, then name + org (D43), never surname-only. `closeness` omitted keeps what was known; `null` is "want to meet, don't know them" (never glows in a run). Each full name in `mutuals` becomes its own row, closeness 1, note "mutual connection shown on {name}'s page", source `save` (D29). A mutual is a name, or (D52, LinkedIn's mutual-connections list) a card `{ name, headline?, url?, photo? }`: its url matches an existing row first and is kept with the headline. `photo` (D62): a LinkedIn photo url (`https://media.licdn.com/dms/image/…`, ≤ 1,000) her browser read; anything else is dropped, never a 400; the newest non-empty one is kept. Name 2–100, url http(s), ≤ 50 mutuals, ≤ 20 tags, note ≤ 1,000 |
| `GET /api/crm/people?owner=` | — | `{ people: CrmPerson[] }` | Newest first, with receipts and nudges. `CrmPerson.photoUrl?` (D62, additive): their LinkedIn photo url, loaded by her browser only |
| `PATCH /api/crm/people/:personKey` | `{ owner, note?: string \| null, tags?: string[] ≤ 20, closeness?: 1 \| 2 \| 3 \| null, wantToMeet?: boolean, contacted?: boolean }` | `{ ok: true, person: CrmPerson }` | D57: the People page's inline edits. `null` clears a field; tags are replaced (deduplicated); `contacted: true` sets `lastContact` to now (`false` clears it). A closeness, a `contacted` or `wantToMeet: true` makes a Smart Scout suggestion hers (`suggested` cleared). 404 when she has no such row. `CrmPerson` gains `lastContact?` (additive) |
| `GET /api/crm/goals?owner=` | — | `{ runs: GoalRun[] }` | D57: her runs (web app or chat, ≤ 60), newest first, her linked identities' included; a run still in memory is read live. `GoalRun = { runId, goal, status, stage: active \| done \| failed, createdAt, replay, targets: { name, org?, headline?, fit, sourceUrl? }[], tapped, paths, best?: { pathId, kind, names, score, why, cardUrl? }, cards: { id, pathId, rung, url }[], stats }`. Card links are the public `/c/<id>` view, never the bridge token (`lib/goals.ts`) |
| `GET /api/crm/aliases` | — | `{ canonical, aliases: string[], links: string[] }` \| 401 | D57/D67: the keys on her phone identity |
| `POST /api/crm/aliases` / `DELETE /api/crm/aliases` | `{ alias }` (`owner` ignored) | `{ ok, canonical, alias, merged }` \| 400 `{ ok: false, error }` \| 403 (a phone) \| 401 | D67: add or remove one link; same rules as `/api/auth/profile` |
| `POST /api/auth/phone/start` | `{ phone }` (E.164, or 10 digits = +1) | `{ ok, masked: "+1 •••• 0123", phone (same), expiresAt, resendAfterMs, code? }` \| 400 \| 429 `{ error, retryAfterMs? }` \| 502 | D65: texts "Your StanLead code is 123456. Reply STOP to opt out." `code` (also `devCode`) only with `ALLOW_MOCK=1` outside production. CORS for the extension (D67) |
| `POST /api/auth/phone/verify` | `{ phone, code, client?: "web" \| "extension" }` | `{ ok, owner, phone (masked), name?, links, merged, token? }` + (web) `Set-Cookie: stanlead_session` (HttpOnly, SameSite=Lax, Secure on https/production, 30 days sliding) \| 401 `{ error }` | D65: constant-time HMAC compare; 5 wrong tries burn the code; 20 guesses a minute per IP. D67: `client: "extension"` sets no cookie and returns `token` for `Authorization: Bearer`; only its SHA-256 is stored |
| `GET /api/auth/me` | cookie or bearer | `{ signedIn: true, owner, phone (masked), name?, links, aliases }` \| 401 `{ error: "sign_in" }` | D65/D67 |
| `POST /api/auth/profile` | `{ name?, addLinks?: string[], removeLinks?: string[] }` | the `/me` body + `{ merged, errors? }` \| 400 (every added link refused) \| 401 | D67: adding a link merges its old typed-link owner's data into her network (D57 merge); a link already on another phone or a phone number is refused; removing only detaches; `""` clears the name |
| `POST /api/auth/logout` | cookie or bearer | `{ ok: true }`, cookie cleared, session row deleted (a bearer token is revoked) | D65/D67 |
| `GET /api/extension` | — | the extension zip \| 404 | D57: `extension/stanlead-extension.zip` when this server has a build (`corepack pnpm ext:build`); the People page links it in its install steps. `HEAD` answers the same status |
| `DELETE /api/crm/people/:personKey?owner=` | — | `{ ok: true }` | Forgets one person, their receipts and nudges. `DELETE /api/crm/people?owner=…&all=1` forgets everyone (without `all=1`: 400) |
| `POST /api/crm/scout` | `{ owner, limit?: 1–25 }` (default 10) | SSE · `scout.*` | Refreshes the most stale saved people from the open web (`lib/crm-scout.ts`, `SCOUT_BUDGET_MS` 60 s, aborted when the client leaves). Rate-limited like a run |
| `POST /api/crm/ingest` | `{ owner, personKey, url, title?, text, links?, photo? }` (photo, D62: kept only from their own LinkedIn profile page) | `{ updated, changes: string[], nudges: CrmNudge[], skipped? }` | Browser Scout (D52): one public page the user's own Chrome read. The server never requests `url`; it runs Scout's per-page step (`learnFromPages`) on `text`: the page must name the person and be theirs or name their org (else `skipped`, no model call); a LinkedIn `/in/` page is read like their own profile result (org and headline); the hooks prompt gives receipts and `new_post` / `job_change` nudges; every quote passes `verifyQuote` on `text`. 400 when `publicUrlBlockReason` blocks `url`, 404 for an unknown `personKey`. `text` 1–16,000 chars (the extension sends ≤ 12,000), ≤ 200 links, body ≤ 128 KB; `crm` bucket |
| `POST /api/crm/agent-step` | `{ owner, mission: "enrich" \| "leads" \| "connections", task: { goal? \| personKey? }, observation?: { url, title, text ≤ 8,000, links: { i, text, href }[] ≤ 60 }, search?: string (2–200), history: string[], step? }`, exactly one of `observation` / `search` | `{ action: AgentAction, kept: Kept[], dropped: { kind, name, why }[], page?: { url, title, text, links } }` | Smart Scout (D53): one step of the goal-driven browser agent. With `observation`, the user's own Chrome sent the page it shows; the server never requests `url`. With `search` (a task's first step, or after the model's `search` action), the server runs `search(query, 8)` from `lib/search.ts` (cache, breaker, blocked domains, snippet-only LinkedIn unchanged) and the model reads a results page (title "Search: {query}", numbered results with title, url and snippet ≤ 700 chars, links = the result urls), returned as `page`; a failed search ends the task (`done`). A finding on a results page must also pass the checks inside one result's own block, and its evidence url is that result's url (`via: "smart-search"`). The fast model (`lib/prompts/scoutAgent.ts`, temperature 0) returns exactly one action: `open_link {index}` \| `search {query}` \| `scroll` \| `back` \| `record {findings}` \| `done {reason}`. Links that act (`refusedLink` in `lib/agent-guard.ts`: submit, buy, follow, connect, message, like, login, checkout…) are hidden from the model. On `record`, each finding `{ kind: role \| post \| lead \| connection, name, otherName?, org?, title?, quote }` is kept only when the quote is verbatim in `text` with the person named in full beside it (`nameNearQuote`), and a connection passes `acceptEdge` on both names; kept role/post → `ingestPage` + a `via: "smart"` receipt (a new org named in the quote updates the row with a `job_change` nudge); kept lead → a new `wantToMeet`, `suggested` row, never a closeness (rule 2); kept connection → receipts on both people and the new person as a `suggested` row noted "publicly connected to {name}". `leads` needs `task.goal`, the others `task.personKey` (404 if unknown). 400 when `publicUrlBlockReason` blocks `url`; body ≤ 64 KB; `crm` bucket |
| `POST /api/crm/import` | `{ owner, people: { name, headline?, url (linkedin.com/in/), photo? }[] (1–200), source: "linkedin" }` | `{ ok: true, saved, added, merged }` | D54: a batch of the user's own LinkedIn connections, read in her own browser (chat tool `linkedin_sync_connections`). Merged by profile url first, then the full-name rule; closeness 1 unless she said more; labelled "your LinkedIn connection"; one `via: "linkedin"` receipt each. LinkedIn rows have their own cap (5,000) so a big sync never pushes out people she saved. The server never requests linkedin.com |
| `GET /api/crm/targets?owner=` | — | `{ runs: { runId, goal, status, createdAt, targets: { dId, name, org?, linkedinUrl? }[] }[] }` | D54: the owner's 3 newest runs with targets (by the indexed `runs.owner_key` column), and each target's own LinkedIn url when the run knows it (their url, or a `/in/` url whose slug carries their surname) |
| `POST /api/run/:id/mutuals` (LinkedIn body) | `{ owner, dId, profileUrl?, mutuals: { name, headline?, url (linkedin.com/in/) }[] ≤ 1000 }` | `{ ok: true, added, matched, tapped, paths, saved }` | D54: the mutuals LinkedIn showed her for target D, read in her own browser. Each becomes a labelled B–D edge (`evidenceVia: "linkedin"`, "LinkedIn shows B as a mutual connection with D", never counted as verified), an A–B receipt, a tap (closeness 1, "LinkedIn mutual connection") unless she already tapped B, and a CRM connection. 403 when the run isn't hers; 409 while ranking; a ranked run re-ranks. CORS for the extension. The `{ dId, image }` body (#30) is unchanged |
| `POST /api/li/ingest` | `{ owner, people: { url (linkedin.com/in/), name, headline?, org?, location?, degree: 1\|2\|3, photo? }[] ≤ 200, links?: { a (url), b? (url) \| bName?, via: "shared" \| "connection" }[] ≤ 1,000, jobId? }` (≤ 256 KB) | `{ ok: true, people, links, newLinks, runs }` | D56: what her browser read on her own LinkedIn (a people search with the 2nd- or 3rd-degree filter). A shared link: LinkedIn named b, her 1st-degree connection, on a's insight line; b without a url is kept as `name:{normName}` and resolved against her connections at lookup. The closest degree seen wins. Her live runs' targets get any new bridges at once (`runs` = runs that gained taps). Owner-scoped |
| `GET /api/li/graph?owner=&q=` (or `&url=`) | — | `{ people: { name, url, headline?, org?, location?, degree, bridges: { name, url?, headline?, photoUrl? }[], seenAt, photoUrl? }[] }` | D56: her graph by name / org words (every word), or one profile url; closest degree first, ≤ 25. Bridges: her 1st-degree connections LinkedIn showed as connected to a 2nd-degree person. 400 without `q` or `url` |
| `GET /api/li/status?owner=` | — | `{ people: { 1, 2, 3 }, links, lastSync?, lastIndex?, queued, running, jobs: JobView[], recent: JobView[] }` | D56: counts by degree, the last sync, the jobs waiting or running and the last 5 finished. `JobView = { id, kind, state: pending\|claimed\|running\|done\|failed, keyword?, degree?, target?, pages, maxPages, found, source, note?, label, createdAt, updatedAt }`; `label` is the line to show ("Indexing your network around Shopify: 3 of 5 pages") |
| `POST /api/li/jobs` | `{ owner, kind: "sync_connections" }` \| `{ owner, kind: "index", keyword, degree?: 2\|3, target?, maxPages? (1–10, default 5), source? }` | `{ ok: true, queued: true, job }` \| `{ ok: true, queued: false, why, job? }` | D56: asks her extension to read her LinkedIn. Not queued twice (an index once a week per keyword + degree, a sync once an hour), ≤ 20 waiting, ≤ 40 a day. The same route takes the extension's progress: `{ owner, id, state: "pending" \| "running" \| "done" \| "failed", pages?, found?, note? }` → `{ ok, job }` (404 when the job isn't hers) |
| `GET /api/li/jobs?owner=` (`&claim=1–5`) | — | `{ jobs: JobView[] }` | D56: her jobs of the last 3 days; with `claim`, the extension claims her oldest waiting jobs (a claim with no progress for 30 min goes back to waiting) |
| `POST /api/chat` | `{ owner, name?, chatId, message (1–2,000), history: { role: "user" \| "assistant", text }[] ≤ 20, linkedin: boolean }` | SSE · `ChatEvent` | D55: one chat turn (see § Chat). `llm` bucket; body ≤ 128 KB; CORS for the extension |
| `POST /api/chat/tool-result` | `{ owner, callId, ok, result?, error? }` | `{ ok: true }` \| 404 | D55: what a client tool returned. 404 when no turn of this owner waits for `callId` |
| `POST /api/chat/act` | `{ owner, act: "tap", runId, personId, closeness }` \| `{ owner, act: "dismiss", runId?, personId?, personKey? }` \| `{ owner, act: "save", person, personKey?, wantToMeet?, closeness? }` \| `{ owner, act: "messages", runId, pathId }` | `{ ok: true, text?, card? }` | D55: one card button, no model. Run acts only on the owner's runs (403). Dismiss of a CRM row only for a `suggested` one (409 otherwise). `know` bucket |
| `GET /api/chat/hello?owner=&hour=&name=` | — | `{ text, cards: NudgeCard[], suggestions }` | D55: the greeting the side panel shows on open, from this week's nudges ("Good morning, Kenny. 2 changes in your network this week."). No model |

The `/api/crm/*`, `/api/li/*` and `/api/chat/*` routes (and the LinkedIn body of `/api/run/:id/mutuals`) answer CORS for any `chrome-extension://` origin and the app's own origin (`lib/crm-http.ts`, `OPTIONS` preflight 204), and use the `crm` rate-limit bucket (12× the run budget; scout uses the run bucket; ingest uses `crm`, so a 30-page browser session fits).

Pages: `/` (the app: input → orbit → results), `/chat` (D55), `/people` (goals, leads, network, D57), `/c/[id]` (Path Card: bridge view with a valid `?k=`, target view without), `/dev/phone` (Text StanLead fake phone, ALLOW_MOCK=1 only).

### Text StanLead states (`lib/messaging/conversation.ts`)

One conversation per sender handle, in the `conversations` table: `new → profile → knows → researching → numbers → done`. The profile is kept across goals. `knows` (D49) is stored as state `profile` with the new profile saved (the states are fixed in `lib/db.ts`).

| State | A text that is… | StanLead does |
|---|---|---|
| any | `new`, `reset`, `start over` | Stops the run being watched, goes to `new` **keeping the saved profile**, replies "Fresh start. {ASK_GOAL}" |
| any | `profile`, `change profile`, `new profile`, `update profile` | Forgets the saved profile. While a goal is in progress (`researching`, `numbers`, `profile`) that run is dropped and the goal waits in `profile` ("Send your Stan Store or link-in-bio, or tell me who you are in one line."); otherwise back to `new` |
| `new` | a goal (5+ characters) | With no saved profile: `profile`, asks for it. With one: starts the run at once ("New goal: {goal}. Using your saved profile. Reply \"profile\" to change it." then "Looking for who can say yes…") |
| `profile` | anything | Parses the profile line, saves it, asks "Anyone you already know in this area? Send names, or 'skip'." (`knows`) |
| `knows` | full names (comma, semicolon, newline or "and" separated, 2+ capitalised words each; "know well" / "close" after one = closeness 3) | Starts the run with them as `knows` (at most 10) |
| `knows` | `skip`, `no`, `none`, `nobody`, `pass`, … | Starts the run with no names |
| `knows` | anything else | Asks again with an example; still skippable |
| `researching` | anything | "Still looking…" |
| `numbers` | numbers or `none` | Taps, then phase 2 |
| `done` | thanks or OK ("thanks", "ok", "got it", …) | "Anytime. Text me your next goal anytime." |
| `done` | `deeper`, `go deeper`, `look further`, … (D50) | Runs the go-deeper pass on the conversation's run ("Looking one step further out. This takes about 30 seconds…"). After `deeper.done`: a better path found through someone already tapped is texted like a result ("One step further, I found a better way in:"); the new ring-2 people go out as a numbered list ("One step further out:\n1. Omar Diaz: co-authored with Priya, near Lorinda") and the state moves to `numbers` with those picks, so a reply taps them and ranks again; with neither, "I looked one step further and found nobody new with a link I could prove." Once per run |
| `done` | anything else | **The next goal**, exactly as in `new` (live round 4: a goal sent right after the card used to be dropped) |

**The vouch text.** When B records a vouch on a Path Card (`vouch()` in `lib/cards.ts`), StanLead texts the handle whose conversation's run owns that card, in any state and through the same per-handle queue and splitting: the conversation's run is the card's run, its replay, or its source (cards are shared by a run and its replays, D25). Intro: "{B} just vouched for you (intro). Send {D} this: {PUBLIC_BASE_URL}/c/{id}" then "{B} offered to introduce you; they'll reach out to {D}."; Mention me: the first line with "(mention me)". Advice only and Not now send nothing (they don't make the card Vouched). The link is always the target view, never the bridge's `?k=` link. Web runs have no conversation, so nothing is sent; B and D are never texted. At most once per card per level (a repeat of the stored level, or a level already texted in this process, is skipped). A failed send is logged and never fails the vouch. A conversation that has moved on to a new goal no longer matches the old run's card.

The result ends "Text me your next goal anytime." When the best path scores under `DEEPER_BELOW` (0.2) or there is none, the run has targets and no go-deeper pass yet, the line before it is "Reply 'deeper' and I'll look one step further." (D50). The numbered list labels a one-way link from the listed person's side of the stored edge, with the why prompt's verbs (`RELATION_VERB`): "Rose Hamilton: hosted Oyéta" when Rose is the edge's `from`, "was hosted by Oyéta" when she is its `to` (likewise `guest_of`, `sponsored`, `invested_in`, `mentored`); two-way relations keep their short label ("worked together").

### `POST /api/run/:id/know` bodies

```ts
{ personId: string; closeness: 1 | 2 | 3; voiceNote?: string }   // tap, or update a tap
{ personId: string; remove: true }                                 // untap
{ personId: string; dismiss: true }                                // hide a "we think you know them" glow
```

`personId` must exist in the run's `people`, otherwise 404. Taps on D itself are allowed ("I know them already").

### Who the owner is (D65, D67, `lib/auth/session.ts` `ownerFrom`)

The phone is the identity (D67). `ownerFrom(req)` is the session's owner (her phone's `sms:+…` key through D57 aliases) from the `stanlead_session` cookie or `Authorization: Bearer <token>` (the extension, from verify with `client: "extension"`), and nothing else. Personal routes (`/api/chat*`, `/api/crm/*`, `/api/li/*`, the LinkedIn-mutuals body of `/api/run/:id/mutuals`, `/api/auth/me`, `/api/auth/profile`) answer **401 `{ error: "sign_in" }`** without a session; the client sends her to `/login?next=…`. An `owner` body field or `?owner=` param is ignored. `POST /api/run` signed in fills a profile with no name or links from hers and keys the run's memory to her; signed out the run works but has no owner (no network read or written). A tap on `/api/run/:id/know` or `/know-name` changes the run for anyone with its id, and writes her network memory only when signed in as the run's owner. Public: `/?demo=…`, `/api/demo/*`, `/c/[id]` and its vouch/accept routes, `/api/health`, the Pingram webhook (the texter's number is its identity, the same key web login gives it), mock mode. CORS on personal and auth routes echoes chrome-extension and app origins and allows `content-type, authorization`; never credentials.

### Abuse limits (public host)

Every cost-bearing route answers 429 (`Retry-After: 60`) when the client IP's bucket is empty and 413 when `Content-Length` is over the route's cap; the SSE routes 429 past `SSE_MAX_PER_IP` open streams. Budgets and the team bypass: 07 § Security on the public URL.

### Input validation (zod, on every body)

- `goal`: 5–500 characters, trimmed.
- `profile.name`: optional, 1–100 characters. `profile.about`: at most 200. `profile.links`: at most 5, each a valid `http(s)` URL. A name or at least one link is required ("Give a name or a link", D48).
- `closeness`: 1, 2 or 3. `voiceNote`: at most 1,000 characters.
- `level`: `intro`, `mention`, `advice` or `not_now`. `audio`: `audio/webm`, `audio/mp4`, `audio/mpeg` or `audio/ogg`, at most 2 MB.

## Core types (`lib/types.ts`)

```ts
type Profile = { name: string; about?: string; links: string[] };          // the run's: always a name ("You" until read, D48)
type ProfileInput = { name?: string; about?: string; links: string[] };    // what POST /api/run takes: a name or a link (D48)

type Goal = { intent: string; domain: string; constraints: string[] };

type Person = {
  id: string;              // stable id, e.g. "maya-lee@glow-recipe"
  name: string; aliases: string[]; handles: string[];   // handles like "@jordanpark"
  headline?: string; org?: string; urls: string[];
  orgEvidence?: { url: string; quote: string; via?: "import" };   // proof they work at org (company paths, org ring); via "import" = A's LinkedIn export (D29)
  photoUrl?: string;                                      // P1
  honorific?: string;                                     // D43 follow-up 2: "Dr." as the page wrote it; name and id never carry it
};

type Mention = { mid: string; name: string; handle?: string; org?: string; role?: string; url: string; quote: string };

type Relation = "cofounded" | "worked_with" | "same_team" | "hosted" | "guest_of"
  | "coauthored" | "sponsored" | "collaborated" | "invested_in" | "mentored" | "other";

type Edge = {
  id: string; from: string; to: string;          // Person ids
  relation: Relation;
  evidenceUrl: string; evidenceQuote: string;    // the quote passed verifyQuote on that page
  evidenceVia: "page" | "snippet" | "import" | "screenshot" | "memory" | "linkedin";   // snippet = search result only (e.g. LinkedIn); import / screenshot = A's own data (D29); memory = A's earlier tap, suggestion only (D40); linkedin = a mutual LinkedIn showed in A's own browser (D54), A's own data, never counted as verified
  pageDate: string | "unknown";
  confidence: number;                            // RELATION_WEIGHT × recency
  foundVia: string[];                            // query ids that surfaced the page (debug)
  authorMatch?: "handle" | "byline";             // D42: a first-person quote on the "from" person's own page ("from Mike's own post")
  alsoAt?: string[];                             // D43 follow-up 2: mirror pages with the same quote for the same pair (receipts may list them)
  displayQuote?: string;                         // D43 follow-up 2: what a receipt shows (UI: displayQuote ?? evidenceQuote); evidenceQuote is what was checked
};

type TargetSpec = {
  namedTargets: { name: string; org?: string; why: string }[];
  roles: string[]; orgTypes: string[]; exampleOrgs: string[];
  queries: string[]; mustHave: string[]; why: string;
  ties?: string[];
  prefer?: string[];   // soft fit signals, A's audience among them; never a cap (D44 follow-up 2); additive
};

type Target = { person: Person; fit: number; fitReason: string; sourceUrl: string; sourceQuote: string; named: boolean };

type Ring = "linked" | "org";
type Near = { personId: string; ring: Ring; via?: string; depth?: 2 };   // D50: ring 2, found around `via` (a ring-1 person of this target); additive

type Know = { personId: string; closeness: 1 | 2 | 3; voiceNote?: string; at: number };

type ParsedNote = {
  closenessAdjust: -1 | 0 | 1;
  sharedContext: string;     // <= 12 words
  lastContact: "recent" | "this_year" | "years_ago" | "unknown";
  willingToAsk: boolean;
  hash: string;              // of the voice note it was parsed from
};

type Path = {
  id: string;
  kind: "known" | "direct" | "company" | "chain";   // chain (D50), additive
  nodes: string[];           // [A, D] | [A, B, D] | [A, B, C, D] (chain)
  edges: Edge[];             // B–D edges (direct) or A–D edges (known); chain: B–C then C–D edges; public A–B edges as receipts
  orgEvidence?: { url: string; quote: string; via?: "import" };   // company paths; a chain's shared-org hop
  orgLink?: 1 | 2;           // chain only: which hop is a shared org (1 = B–C, 2 = C–D); orgEvidence is nodes[orgLink]'s
  fit: number; linkStrengths: number[]; score: number;
  weakest: { index: number; label: string };      // "Jordan → Maya: panel at Creator Week (creatorweek.com)"
  flags: ("unsure" | "dormant")[];
  why: string;
};

type Hook = { hook: string; url: string; date: string | "unknown" };

type TalkingPoints = { withB: string[]; withD: { point: string; url: string | null }[] };

type Messages = {
  toB?: string; forwardable?: string; toD: string; subjectLine?: string;
  forwardableToD?: string;   // chain only (D50): the short note C sends D; `forwardable` is then B's note to C. Additive
  talkingPoints: TalkingPoints;
  style: "mine" | "generic";
};
// RunSnapshot gains `deeper?: { at, added: string[], queries, ms, partial? }`: the last go-deeper pass (D50).
// PublicCard gains `forwardableToD?` (a card frozen from a chain).

type Fallback = { dId: string; steps: { action: string; where: string; url: string; why: string }[] };

type RunStats = { pagesRead: number; edgesVerified: number; edgesRejected: number; people: number; ms: number };   // the last three are exact counts from the snapshot (05 § Stats, D43)

type StepId = "profile" | "spec" | "targets" | "orbit" | "notes" | "rank" | "messages" | "fallback";

type RejectedEdge = {
  url: string; from: string; to: string; quote: string;
  reason: "quote_not_found" | "name_missing" | "names_far_from_quote" | "self_edge" | "quote_too_short";
};

// Shared places (D39, additive). The quote passed verifyQuote on url and names the place;
// the person is named within 600 characters of it. Matching is code only (lib/places.ts).
type PlaceType = "event" | "org" | "school" | "show" | "campaign";
type Place = { name: string; type: PlaceType; quote: string; url: string; fromProfile?: true };   // fromProfile: A's own words (a school, Step 1 → 5b), url ""
type SharedPlace = { personId: string; place: { name: string; type: PlaceType }; aQuote: string; theirQuote: string; urls: string[] };   // urls: [A's page, their page]
type Places = { found: Record<string, Place[]>; shared: SharedPlace[] };   // RunSnapshot.places?

// Path Cards
type Rung = "found" | "confirmed" | "vouched" | "accepted";
type VouchLevel = "intro" | "mention" | "advice" | "not_now";

type PublicCard = {
  id: string; rung: Rung; createdAt: number;
  a: { name: string; about: string; bookingUrl?: string };
  goal: string;
  people: Record<string, Person>;      // only the people on the path
  path: Path;
  forwardable?: string; toD: string; talkingPointsWithD: TalkingPoints["withD"];
  toB?: string;                        // only with a valid bridge token
  bridge: boolean;                     // true when the request had a valid token
  vouch?: { level: VouchLevel; hasAudio: boolean; at: number };
  acceptedAt?: number;
  creator?: CardCreator;               // D45, additive; cards made before it omit it
};

// The media kit (D45): frozen from the run snapshot when the card is created (`creatorOf`,
// lib/cards.ts), stored in the card's payload, served on the bridge and the target view.
type CardCreator = {
  name: string;                        // snap.profile.name
  handle?: string;                     // normalized.handles[0], e.g. "@kaybeauty"
  bookingUrl?: string;                 // normalized.bookingUrl (same as a.bookingUrl)
  storeUrl?: string;                   // https://stan.store/<h> from A's links, booking link or offer urls
  offers?: { title: string; kind: OfferKind; price?: string }[];   // normalized.offers: ≤ 3, freebies last; absent with no offers
  audience?: string;                   // normalized.audience
  platforms?: string[];                // normalized.platforms
  proof: { label: string; url: string }[];   // ≤ 6, see below
};
```

**`creator.proof`** is only what the run verified, never model text (rule 3): first each edge on the card's path whose id is in `snap.edges` with the same `evidenceUrl` (so memory, import and screenshot edges, which have no url or aren't in `snap.edges`, drop out), labelled `"{from} and {to}: {relation label} ({domain})"`; then, on a company path, the org evidence that puts B at D's org (`path.orgEvidence`, checked by the org-evidence rule before the path was built; an `import` row gives nothing), labelled `"{B's first name} works at {org} ({owner}'s post|profile)"` when the LinkedIn url's slug spells the full name of someone in the run, else `"… ({domain})"`, e.g. "Nikolai works at Shopify (Paul Neuhart's post)"; then each `snap.places.shared` entry with D, labelled `"{A} and {D}: both at|on|in {place}"` with A's page (`urls[0]`) as the url, or their page when A's side is A's own words (url ""); then A's own places from public pages (`places.found.a` with an `http(s)` url, not `fromProfile`), one per place, labelled `"{A}: {quote} ({domain})"` (the quote when ≤ 80 characters, else "at {place}"), e.g. "Kenny Ro: BorderHacks 2021 Winner Best Unfinished Hack (devpost.com)". Duplicates are dropped; only `http(s)` urls.

The run snapshot type (`RunSnapshot`) is in [03-architecture.md § Run snapshot](03-architecture.md#run-snapshot).

## SSE events (`lib/events.ts`)

```ts
type RunEvent = { seq: number; t: number } & (
  | { type: "run.started"; runId: string; replay: boolean; phase: 1 | 2 }
  | { type: "step.started"; step: StepId; label: string }
  | { type: "step.progress"; step: StepId; message: string; url?: string }
  | { type: "step.completed"; step: StepId; summary: string; ms: number; partial?: boolean }
  | { type: "spec.ready"; spec: TargetSpec }
  | { type: "target.found"; target: Target }
  | { type: "person.near"; dId: string; ring: Ring; person: Person; edge?: Edge; orgEvidence?: { url: string; quote: string; via?: "import" };
      via?: string; depth?: 2 }                                                    // D50: ring 2, linked to `via`, not to dId
  | { type: "edge.added"; dId: string; personId: string; edge: Edge; via?: string; depth?: 2 }   // D43: a later edge for someone already near; D50: via/depth as above
  | { type: "deeper.started"; dIds: string[]; around: string[]; queries: number }  // D50
  | { type: "deeper.done"; added: number; paths: number; ms: number; partial?: boolean }   // D50: ends the /deeper stream
  | { type: "person.seen"; dId: string; seen: Seen }                             // D60: an unverified name, listed only
  | { type: "person.suggested"; personId: string; dId: string; edgeId: string; person?: Person }   // "we think you know them"; person (D62): sent again when the match added their LinkedIn photo
  | { type: "people.merged"; into: string; from: string[] }
  | { type: "place.shared"; personId: string; place: { name: string; type: PlaceType }; aQuote: string; theirQuote: string; urls: string[] }   // D39
  | { type: "stats"; stats: RunStats }                                             // honesty counter, ≤ 2/s
  | { type: "research.done"; stats: RunStats }                                     // ends phase 1
  | { type: "path.ranked"; paths: Path[]; people: Record<string, Person> }
  | { type: "messages.ready"; pathId: string; messages: Messages; flagged?: string[] }
  | { type: "fallback.ready"; fallback: Fallback }
  | { type: "debug"; kind: "llm" | "search" | "page" | "messages"; detail: DebugInfo }   // debug overlay only; "messages" (D38) adds detail.note
  | { type: "run.completed" }                                                      // ends phase 2
  | { type: "error"; step?: StepId; message: string; recoverable: boolean }
);

type DebugInfo = { tag: string; cache: boolean; ms?: number; model?: string; inTok?: number; outTok?: number; url?: string; query?: string; note?: string };
// Step 4 tags every name the orbit model returned that gets neither a person.near nor a rejection:
// "drop:<reason>" (no-name, no-quote, no-org-ring, cap, focal, is-a, no-full-name, dup), note = the name.
```

| Event | Emitted by | What the UI does |
|---|---|---|
| `run.started` | runner / replay | Stores `runId`, puts `?run=` in the URL |
| `step.*` | runner, every step | Step strip and feed lines |
| `spec.ready` | step 2 | Read-only role and org chips |
| `target.found` | step 3 | Adds a target tab; the first one becomes the orbit's centre |
| `person.near` | step 4 | A chip appears in that target's orbit (`linked` = inner ring, `org` = outer ring). Sent once per (person, target), and once more with `linked` when an org chip moves inward (D43) |
| `edge.added` | step 4 (D43) | Another verified edge for someone already in that target's orbit: the reducer adds it to `edges`, so the chip's label (strongest edge) and receipts update. No feed line. With `via` (D50) the edge joins this person to `via`, not to the target |
| `deeper.started` | go-deeper pass (D50) | "Looking one step further" state; `around` are the ring-1 people being expanded (their chips can pulse) |
| `person.near` with `depth: 2` | go-deeper pass (D50) | A ring-2 chip, drawn outside `via`'s chip (its edge joins it to `via`); tappable like any chip |
| `deeper.done` | go-deeper pass (D50) | Ends the pass and the `/deeper` stream: "{added} more people one step further out"; any `path.ranked` before it already replaced the results |
| `person.seen` | step 4 (D60) | An unverified name (`Seen { name, role?, url, quote, why: "org_check" \| "cap" }`), at most 12 per target, once per name. The reducer keeps it in `seen[dId]`; the people list shows it last, "unverified · seen on {host}". Never a person, chip, edge, path or count. A tap calls `know-name` with `{ dId, name }` |
| `person.suggested` | step 4 (A side) | The chip glows: "We think you know them" (with the A-side receipt) |
| `people.merged` | step 4 / step 6 | Collapses duplicate chips; moves taps to the kept id |
| `place.shared` | step 4 (D39) | A and this person share a checked place: a cue chip "You and Maya: Creator Week 2025" (not built yet; the reducer ignores it). Both quotes are on their pages. `snap.places.shared` holds the same entries |
| `stats` | step 4 | Honesty counter: pages read · links verified · rejected. Exact counts from the snapshot: distinct verified links (pair, relation, url), distinct rejected candidates, distinct orbit people (not A, not targets): [05 § Stats](05-pipeline.md#stats-and-researchdone) |
| `research.done` | runner | Feed says "Done researching"; the Find my path button pulses if nothing's tapped yet |
| `path.ranked` | step 6 | Switches to Results (or waits for `fallback.ready` if empty) |
| `messages.ready` | step 7 | Fills the message panel and talking points for that path |
| `fallback.ready` | step 8 | Shows the earn-a-link plan |
| `debug` | llm / search / fetchPage / step 7 | Debug overlay only. Stored, **not re-emitted during replay**. Step 7's `kind: "messages"` (D38) carries a `note`: the Your-voice fallback, or the lint result of a message kept despite failing |
| `error` | any | Recoverable: a small note in the feed. Fatal: Error screen with "Use cached demo" |

A phase-1 stream ends after `research.done` or a fatal `error`. A phase-2 stream ends after `run.completed` or a fatal `error`. A `/deeper` stream (D50) ends after `deeper.done` or a fatal `error`.

### Chat (`lib/chat.ts`, `lib/chat-tools.ts`, `lib/prompts/chat.ts`, D55)

One user message is one turn. The strong model (`chatPrompt`, temperature 0, JSON) returns one move at a time: `{ action: "tool", tool, args, say? }` or `{ action: "reply", text, suggestions? (≤ 3) }`. StanLead runs the tool and shows the model its result (JSON, cut at 3,500 chars) until it replies; at most `MAX_TOOL_CALLS` = 8 tool calls a turn, then a plain reply. A call is checked first (`parseToolCall`): an unknown tool, bad arguments, a repeated identical call, or a LinkedIn tool with LinkedIn off comes back to the model as an error, never runs. Run tools only touch the owner's own runs. The model never writes a card: cards are built from tool results, each person with the quote and url that proved them (rule 1).

| Tool | Where | What it reuses |
|---|---|---|
| `start_run(goal, links?, knows?)` | server | `startOrReplay` exactly as `POST /api/run`, profile = her link + name from setup (a goal she already ran reuses that run's profile, so it replays). Streams the run's step labels, progress and "Found X at Y" as `progress`; then target and near-people cards. With LinkedIn on: checks her mutuals with the top 2 targets by itself and ranks (auto work) |
| `run_status(runId)`, `tap(runId, personId, closeness)`, `find_paths(runId)`, `messages(runId, pathId)`, `go_deeper(runId)` | server | the run snapshot; `applyKnow`; `phase2` (path cards); `writeMessages` (messages card, cached on the run); `deeper` |
| `crm_people(query?)`, `crm_save(...)`, `crm_nudges()`, `scout_refresh()` | server | `listPeople`; `savePerson`; nudges; server Scout (5 stalest) |
| `web_leads(goal)` | server | Smart Scout's `agentStep` (D53) with `search`, then pages the model opens read by `fetchPage` (≤ 4 steps); leads stored as `suggested`, `wantToMeet` rows |
| `browse(url, goal?)` | client | her browser reads the page; a saved person's page goes through `ingestPage` (D52); with a goal, one `agentStep` on it |
| `linkedin_mutuals(runId?, target?)`, `linkedin_sync_connections(cap?)` | client, LinkedIn on only | D54: the extension reads her LinkedIn and posts to `/api/run/:id/mutuals` and `/api/crm/import`; mutuals then rank into paths. `linkedin_mutuals` shows each mutual as a person card (their LinkedIn as the source) and returns `checked[].people: { name, linkedin, role? }[]` |
| `run_mutuals(runId?, target?)` | server | The LinkedIn mutuals a run already holds per target, by name with their LinkedIn link (person cards); no browsing |
| `person_links(name, runId?)` | server | The urls StanLead holds for a person in the newest run (or runId) and her network, LinkedIn first; none → says so. Never a built url |
| `network_lookup(name?, org?)`, `network_status()`, `index_network(keyword, degree?)` | server (`lib/chat-network.ts`) | D56: her LinkedIn graph (`lookup`, `status`); person cards with degree and bridges ("2nd degree: Cole Ashworth and Ana de la Cruz know them (your LinkedIn)"). `index_network` (LinkedIn on only) queues a job her extension runs. The prompt calls `network_lookup` first for "who do I know at X" |

```ts
type ChatEvent =                                   // `data:` frames, no ids, pings like a run
  | { type: "turn"; turnId: string }
  | { type: "progress"; text: string }             // the Working row: "Searching 'casting producers at MrBeast'"
  | { type: "say"; text: string }                  // an interim line: "Checking your LinkedIn mutuals with Lorinda and Paul…"
  | { type: "client_tool"; callId: string; tool: "browse" | "linkedin_mutuals" | "linkedin_sync_connections"; args: object }
  | { type: "card"; card: Card }
  | { type: "reply"; text: string; suggestions?: string[] }
  | { type: "error"; message: string }
  | { type: "done" };

type Card =
  | { kind: "person"; id; name; role?; org?; why?; quote?; sourceUrl?; sourceLabel?; runId?; personId?; personKey?;
      status?: "lead" | "target" | "near" | "known" | "saved"; actions: ("save" | "know_well" | "know_bit" | "dismiss")[] }
  | { kind: "path"; id; runId; pathId; nodes: string[]; receipt: string; receiptUrl?; why?; own?: true }   // own: a LinkedIn-mutual hop
  | { kind: "messages"; id; runId; pathId; items: { label: string; text: string }[] }
  | { kind: "nudge"; id; name; text; url };
```

A `client_tool` waits (≤ 5 min) for `POST /api/chat/tool-result` with its `callId` from the same owner; Stop (the client closing the stream) settles it as stopped. Waiting calls live in memory: the app is one process (D18). Client results: `browse` → `{ url, title, text, links }`; `linkedin_mutuals` → `{ targets: { dId, name, found, paths, note?, mutuals?: { name, headline?, location?, url }[], profileUrl? }[], status }`; `linkedin_sync_connections` → `{ read, saved, status }`.

**Two clients, one contract.** The extension's side panel and the web app's `/chat` page (`app/chat/Chat.tsx`, `lib/client/chat.ts`; 06 § /chat) call the same four routes with the same bodies; no route is web-only. The web page sends `linkedin: true` and can't run client tools: it answers every `client_tool` with `ok: false` and an error that tells the model to say "That needs the StanLead extension: install it to let me browse and check LinkedIn." (`noExtensionResult`), so browsing and LinkedIn asks end in that sentence instead of a pointer to a menu the web app doesn't have. Handing the tool to an installed extension waits on a job route (`/api/li/jobs`, not on main yet).

### Personal CRM types and scout events (`lib/crm.ts`, `lib/crm-scout.ts`, D51)

```ts
type CrmPerson = {
  personKey: string; name: string; org?: string; headline?: string; closeness?: 1 | 2 | 3; wantToMeet: boolean;
  note?: string; tags: string[]; source: string;   // tap | text | import | save | scout | smart | linkedin
  urls: string[]; handles: string[]; firstSeen: number; lastSeen: number;
  evidence: { url: string; quote: string; at: number; via: "save" | "scout" | "run" | "smart" | "smart-search" | "linkedin" }[];
  nudges: { kind: "job_change" | "new_post"; text: string; url: string; at: number }[];
  suggested?: true;   // D53, additive: found by Smart Scout (a lead or a public connection), not yet saved by her
};

// POST /api/crm/agent-step (D53)
type Kept = { kind: "role" | "post" | "lead" | "connection"; name: string; otherName?: string; org?: string; title?: string;
  quote: string; url: string; personKey: string; status: "saved" | "updated" | "already_known" | "already_saved" };

// POST /api/crm/scout streams these as `data:` frames (no ids, same pings as a run), then closes.
type ScoutEvent =
  | { type: "scout.page"; personKey: string; url: string }            // a page read and accepted as about them
  | { type: "scout.update"; personKey: string; changes: string[] }    // "org: Shopify → Lightspeed", "2 new receipts"
  | { type: "scout.nudge"; personKey: string; nudge: CrmPerson["nudges"][number] }
  | { type: "scout.done"; updated: number; nudges: number };
```

Scout events are not `RunEvent`s and never reach a run's stream. `via: "save"` evidence is what the user's page showed (her own data, D29); `via: "scout"` quotes were each found on the page they cite (`verifyQuote`).

## Server: streaming a run

```ts
// app/api/run/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = RunRequest.parse(await req.json());
  const handle = await startOrReplay(body);     // creates the RunHandle and starts phase 1 (not awaited)
  return sseFrom(handle, -1, req.signal, "research.done");
}
```

```ts
// lib/sse.ts
export function sseFrom(h: RunHandle, after: number, signal: AbortSignal, endOn: "research.done" | "run.completed") {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      const unsub = h.subscribe(after, ev => {
        send(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
        if (ev.type === endOn || (ev.type === "error" && !ev.recoverable)) close();
      });
      send(`: open\n\n`);                                           // flushes headers through buffering proxies
      const ping = setInterval(() => send(`: ping\n\n`), PING_MS);   // 10 s: keeps proxies from cutting a quiet stream
      function close() { clearInterval(ping); unsub(); try { ctrl.close(); } catch {} }
      signal.addEventListener("abort", close);   // browser left; the run keeps going
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
```

- `GET /api/run/:id/events?after=N`: if the run is in the registry, `sseFrom(handle, N, signal, <end event for its current phase>)`. If not, stream the stored `run_events` rows with `seq > N`, then close.
- `POST /api/run/:id/paths`: `phase2(handle, { focusD })` (not awaited), then `sseFrom(handle, handle.lastSeq, signal, "run.completed")`. Subscribe **before** starting phase 2 so no event is missed.

## Client: reading SSE from a POST (`lib/client/sse.ts`)

The client uses `fetch` and a `ReadableStream` reader, not `EventSource` (which only supports GET). Each read races a watchdog: nothing at all (no event, no ping) for `IDLE_MS` (35 s, three missed pings) throws `StreamIdleError`, and the page re-attaches from the last seq like any other dropped stream. The sketch below leaves the watchdog out.

```ts
export async function streamEvents(
  url: string, body: unknown | null,
  onEvent: (e: RunEvent) => void, signal: AbortSignal,
) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = frame.split("\n").filter(l => l.startsWith("data: ")).map(l => l.slice(6)).join("\n");
      if (data) onEvent(JSON.parse(data));
    }
  }
}
```

**Reconnect:** if a stream ends without its terminal event, wait 1 s and call `GET /api/run/:id/events?after=<lastSeq>`. Try up to 3 times, then show "Connection lost — Retry". The reducer ignores events whose `seq` it has already seen.

## Client API (`lib/client/api.ts`)

One module the components use, so mock mode is a single switch (`?mock=1`).

```ts
startRun(profile, goal, mode, onEvent, signal)      // POST /api/run (mock: GET /api/mock-run?phase=1)
know(runId, body)                                    // POST /api/run/:id/know (mock: no-op)
findPaths(runId, focusD, onEvent, signal)            // POST /api/run/:id/paths (mock: GET /api/mock-run?phase=2)
goDeeper(runId, dId, onEvent, signal)                // POST /api/run/:id/deeper (D50; not in lib/client/api.ts yet: the frontend adds it, streamEvents like findPaths)
regenerate(runId, pathId, opts): Promise<Messages>   // POST /api/messages
createCard(runId, pathId)                            // POST /api/cards (mock: returns the "demo" card)
getCard(id, token?): Promise<PublicCard>             // GET /api/cards/:id
vouch(id, token, level, audio?)                      // POST /api/cards/:id/vouch
accept(id)                                           // POST /api/cards/:id/accept
attach(runId, after, onEvent, signal)                // GET /api/run/:id/events
```

## Sample event trace (phase 1, shortened)

This is the shape of `eval/fixtures/demo-phase1.jsonl`, which `/api/mock-run?phase=1` streams. **The names and URLs are placeholders**, not real results.

```jsonl
{"seq":0,"t":0,"type":"run.started","runId":"r_demo","replay":false,"phase":1}
{"seq":1,"t":2,"type":"step.started","step":"profile","label":"Reading about you"}
{"seq":2,"t":900,"type":"step.progress","step":"profile","message":"Reading stan.store/kaybeauty","url":"https://stan.store/kaybeauty"}
{"seq":3,"t":3400,"type":"step.completed","step":"profile","summary":"Beauty creator, 40k on YouTube","ms":3398}
{"seq":4,"t":3410,"type":"step.started","step":"spec","label":"Working out who can say yes"}
{"seq":5,"t":9100,"type":"spec.ready","spec":{"namedTargets":[],"roles":["Creator Partnerships Manager","Influencer Marketing Lead"],"orgTypes":["indie skincare brand"],"exampleOrgs":["Glow Recipe","Topicals"],"queries":["Glow Recipe creator partnerships team"],"mustHave":[],"why":"Mid-size brands run creator deals in-house"}}
{"seq":6,"t":9110,"type":"step.completed","step":"spec","summary":"2 roles, 8 orgs, 9 searches","ms":5700}
{"seq":7,"t":9120,"type":"step.started","step":"targets","label":"Finding who can say yes"}
{"seq":8,"t":11800,"type":"step.progress","step":"targets","message":"Found Maya Lee, Creator Partnerships at Glow Recipe","url":"https://www.linkedin.com/in/example-maya"}
{"seq":9,"t":21500,"type":"target.found","target":{"person":{"id":"maya-lee@glow-recipe","name":"Maya Lee","aliases":["Maya L."],"handles":[],"org":"Glow Recipe","headline":"Creator Partnerships Manager","urls":["https://www.linkedin.com/in/example-maya"]},"fit":0.94,"fitReason":"Runs mid-tier creator deals at a brand in your niche","sourceUrl":"https://www.linkedin.com/in/example-maya","sourceQuote":"Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn","named":false}}
{"seq":12,"t":21600,"type":"step.started","step":"orbit","label":"Mapping who's around them"}
{"seq":13,"t":24900,"type":"person.near","dId":"maya-lee@glow-recipe","ring":"linked","person":{"id":"jordan-park@x","name":"Jordan Park","aliases":[],"handles":["@jordanpark"],"headline":"Beauty creator","urls":[]},"edge":{"id":"e7","from":"maya-lee@glow-recipe","to":"jordan-park@x","relation":"collaborated","evidenceUrl":"https://creatorweek.example/2025/panels","evidenceQuote":"Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park","evidenceVia":"page","pageDate":"2025-06-02","confidence":0.8,"foundVia":["D1:panel"]}}
{"seq":14,"t":25300,"type":"stats","stats":{"pagesRead":11,"edgesVerified":1,"edgesRejected":0,"people":1,"ms":25300}}
{"seq":15,"t":27800,"type":"person.near","dId":"maya-lee@glow-recipe","ring":"org","person":{"id":"priya-shah@glow-recipe","name":"Priya Shah","aliases":[],"handles":[],"org":"Glow Recipe","headline":"Brand Marketing Lead","urls":[],"orgEvidence":{"url":"https://glowrecipe.example/about","quote":"Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023"}},"orgEvidence":{"url":"https://glowrecipe.example/about","quote":"Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023"}}
{"seq":16,"t":31000,"type":"step.progress","step":"orbit","message":"Following lead: Creator Week 2025 panel → reading the speaker list"}
{"seq":17,"t":33200,"type":"person.suggested","personId":"jordan-park@x","dId":"maya-lee@glow-recipe","edgeId":"e3"}
{"seq":40,"t":61000,"type":"step.completed","step":"orbit","summary":"34 people around 3 targets (7 rejected)","ms":39400}
{"seq":41,"t":61010,"type":"research.done","stats":{"pagesRead":41,"edgesVerified":34,"edgesRejected":7,"people":34,"ms":61010}}
```

Phase 2 (`demo-phase2.jsonl`): `run.started {phase: 2}` → `step.*` for notes and rank → `path.ranked` (3 paths) → `messages.ready` ×3 → `run.completed`. The demo card fixture (`demo-card.json`) is a `PublicCard` at rung `vouched`, and `GET /api/cards/demo` serves it when `ALLOW_MOCK=1`.
