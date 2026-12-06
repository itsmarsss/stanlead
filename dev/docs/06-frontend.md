# 06 · Frontend

Spec **v3 (recognition flow)**. The app is one page (`/`) with three screens (**Input → Orbit → Results**) chosen by a single `useReducer` state machine fed by SSE events. The Path Card is a separate, mobile-first page (`/c/[id]`). Reloading `/?run=<id>` restores the screen from `GET /api/run/:id`.

## Screens

```mermaid
stateDiagram-v2
  [*] --> Input
  Input --> Orbit: submit goal
  Orbit --> Orbit: person.near / tap / untap
  Orbit --> Results: Find my path (path.ranked)
  Results --> Orbit: "Tap more people"
  Results --> Input: New goal
  Orbit --> Error: fatal error
  Results --> Error: fatal error
  Error --> Input: Use cached demo / Retry
```

| Screen | What's on it | Key interactions |
|---|---|---|
| **Input** | Big mic button; goal field (words appear as spoken); "About you, in one line"; optional links (collapsible); 3 example goals as chips | Hold to speak or type; Enter submits; `?demo=label` pre-fills |
| **Orbit** | Top: goal + **target tabs** (name, org, fit %). Centre: **OrbitView** for the selected target. Right rail: **HonestyCounter**, **ResearchFeed**, "You know: Jordan, Sam", **Find my path** button. Hint line: "Tap anyone you know." The people list ends with **seen** names (D60: `seenRows`, under "Also seen on their pages" with an "Unverified" badge and "Seen on {host}"), never drawn in the orbit or the paths graph | Tap a chip → KnowPopover (Know well / Know a bit / voice note / Remove); switch target tabs; dismiss a suggestion; tap a seen name → the known-name check (`know-name`); proven, they join the org ring tapped, else the row shows the reason |
| **Results** | Left 40%: top paths (**PathItem**). Right 60%: **MessagePanel** with tabs **Things to talk about · Ask {B} · Forward to {D} · Opener for {D}**, the Your voice / Generic toggle, and **CardPanel** (create and share the Path Card, live ladder) | Select a path; copy / edit / regenerate; create a card and copy the bridge link; "Tap more people" goes back to Orbit |
| **Error** (side state) | "Model access failed" + "Use cached demo" | Loads `/?demo=<first pinned label>` |
| **Path Card** `/c/[id]` | Bridge view (`?k=`): the ask, the path, 4 vouch options, voice recorder. Target view: who A is, the path with receipts, B's voice vouch, the opener, things to talk about, **Book a call** | See [Path Card pages](#path-card-pages-cid) |

When `path.ranked` arrives with `paths: []`, Results shows **FallbackPlan** (earn a link) instead of path items.

## State (`app/state.ts`)

```ts
type Screen = "input" | "orbit" | "results" | "error";

type FeedLine = { seq: number; step: StepId; message: string; url?: string; domain?: string; kind: "info" | "edge" | "lead" | "warn" };

type UIState = {
  screen: Screen;
  mock: boolean;
  runId?: string; replay: boolean; lastSeq: number;
  profile: Profile; goal: string;
  spec?: TargetSpec;
  targets: Target[]; focusD?: string;
  people: Record<string, Person>;
  edges: Record<string, Edge>;
  near: Record<string, Near[]>;
  suggested: Record<string, { dId: string; edgeId: string }[]>;
  knows: Record<string, Know>;              // optimistic; mirrors the server
  dismissed: Record<string, true>;
  stats?: RunStats; researchDone: boolean;
  feed: FeedLine[];                         // capped at 200
  steps: Partial<Record<StepId, { status: "running" | "done" | "partial"; ms?: number }>>;
  ranking: boolean;                         // phase 2 in flight
  paths: Path[]; selectedPathId?: string;
  messages: Record<string, Messages & { flagged?: string[] }>;   // pathId or pathId#generic
  style: "mine" | "generic";
  fallback?: Fallback;
  cards: Record<string, { id: string; bridgeUrl: string; targetUrl: string; card?: PublicCard }>;  // by pathId
  errors: { step?: StepId; message: string }[];
  fatal?: string;
  debug: DebugInfo[];
};
```

## Reducer

```ts
function reducer(s: UIState, a: Action): UIState {
  switch (a.type) {
    case "submit":   return { ...initial, mock: s.mock, profile: a.profile, goal: a.goal, screen: "orbit" };
    case "event": {
      const e = a.event;
      if (e.seq <= s.lastSeq) return s;                       // duplicate after a reconnect
      const n = { ...s, lastSeq: e.seq };
      switch (e.type) {
        case "run.started":      return { ...n, runId: e.runId, replay: e.replay, ranking: e.phase === 2 };
        case "spec.ready":       return { ...n, spec: e.spec };
        case "step.started":     return { ...n, steps: { ...n.steps, [e.step]: { status: "running" } } };
        case "step.progress":    return { ...n, feed: push(n.feed, toLine(e)) };
        case "step.completed":   return { ...n, steps: { ...n.steps, [e.step]: { status: e.partial ? "partial" : "done", ms: e.ms } } };
        case "target.found":     return { ...n, targets: upsertBy(n.targets, e.target, t => t.person.id),
                                          people: { ...n.people, [e.target.person.id]: e.target.person },
                                          focusD: n.focusD ?? e.target.person.id };
        case "person.near":      return addNear(n, e);          // people, edges, near[dId] (upgrade org → linked), feed line
        case "person.suggested": return { ...n, suggested: addSuggestion(n.suggested, e) };
        case "people.merged":    return applyMergeUI(n, e);      // remap near, knows, suggested, focusD
        case "stats":
        case "research.done":    return { ...n, stats: e.stats, researchDone: n.researchDone || e.type === "research.done" };
        case "path.ranked":      return { ...n, paths: e.paths, people: { ...n.people, ...e.people },
                                          selectedPathId: e.paths[0]?.id, fallback: undefined, screen: "results" };
        case "messages.ready":   return { ...n, messages: { ...n.messages, [key(e.pathId, e.messages.style)]: { ...e.messages, flagged: e.flagged } } };
        case "fallback.ready":   return { ...n, fallback: e.fallback };
        case "run.completed":    return { ...n, ranking: false };
        case "debug":            return { ...n, debug: [...n.debug, e.detail].slice(-500) };
        case "error":            return e.recoverable
                                   ? { ...n, errors: [...n.errors, e], feed: push(n.feed, warnLine(e)) }
                                   : { ...n, fatal: e.message, screen: "error" };
        default:                 return n;
      }
    }
    case "know":          return { ...s, knows: { ...s.knows, [a.know.personId]: a.know } };
    case "unknow":        return { ...s, knows: omit(s.knows, a.personId) };
    case "dismiss":       return { ...s, dismissed: { ...s.dismissed, [a.personId]: true } };
    case "focusTarget":   return { ...s, focusD: a.dId };
    case "findPaths":     return { ...s, ranking: true };
    case "backToOrbit":   return { ...s, screen: "orbit" };
    case "selectPath":    return { ...s, selectedPathId: a.id };
    case "setStyle":      return { ...s, style: a.style };
    case "editMessage":   return { ...s, messages: patchMessage(s.messages, a) };
    case "messages":      return { ...s, messages: { ...s.messages, [key(a.pathId, a.messages.style)]: a.messages } };
    case "cardCreated":   return { ...s, cards: { ...s.cards, [a.pathId]: a.card } };
    case "cardStatus":    return { ...s, cards: { ...s.cards, [a.pathId]: { ...s.cards[a.pathId], card: a.card } } };
    case "hydrate":       return fromSnapshot(a.snapshot);
    case "reset":         return { ...initial, mock: s.mock };
  }
}
```

### Side effects (in `page.tsx`, not the reducer)

| Trigger | Effect |
|---|---|
| `submit` | `api.startRun(profile, goal, mode, dispatch)` |
| `run.started` | `history.replaceState(null, "", "/?run=" + runId)` |
| `know` / `unknow` / `dismiss` | `api.know(runId, body)`. On failure, roll back and show a toast |
| `findPaths` | `api.findPaths(runId, focusD, dispatch)` |
| `setStyle("generic")` with no generic messages for the selected path | `api.regenerate(runId, pathId, { style: "generic" })` |
| Selecting path 4 or 5 with no messages | `api.regenerate(runId, pathId, {})` |
| CardPanel open with a card | Poll `api.getCard(id)` every 2 s → `cardStatus` (stops when rung = accepted or the panel closes) |
| A stream ends without its terminal event | `api.attach(runId, lastSeq, dispatch)`, up to 3 tries |
| Load with `?run=` | `GET /api/run/:id` → `hydrate` → reattach if `researching` or `ranking` |
| Load with `?demo=label` | `GET /api/demo/:label` → pre-fill profile and goal |
| Load with `?live=1` | Send `mode: "live"` on submit |
| Load with `?mock=1` | `state.mock = true`; `lib/client/api.ts` switches to the mock routes |

## Components

| Component | Props | Notes |
|---|---|---|
| `GoalInput` | `onSubmit(profile, goal)`, `initial?` | Profile remembered in `localStorage` (wrap in try/catch). Example goal chips fill the field |
| `VoiceButton` | `onInterim`, `onFinal`, `size: "lg" \| "sm"` | Web Speech API, hold to talk; hidden when unsupported (the parent shows a text field) |
| `TargetTabs` | `targets`, `focusD`, `knowsByD`, `onFocus` | Tab = name · org · fit %; a dot when you've tapped someone near that target; "named" badge for named targets |
| `OrbitView` | `target`, `people`, `near`, `edges`, `knows`, `suggested`, `dismissed`, `onChip(personId)` | See [Orbit view](#orbit-view) |
| `OrbitChip` | `person`, `state: "default" \| "suggested" \| "known"`, `ring`, `label` | Initials (or photo, P1), name, sub-line (relation · domain, or @handle) |
| `KnowPopover` | `person`, `evidence`, `know?`, `suggestion?`, `onKnow`, `onRemove`, `onDismiss` | Know well / Know a bit; hold-to-talk voice note (`VoiceButton sm`) with an editable transcript; evidence chips (SourceChip); keys `1` / `2`, `Esc` |
| `ResearchFeed` | `lines` | Auto-scrolls unless the user scrolled up. Favicon from `https://{domain}/favicon.ico`, letter avatar on error. Lead lines styled "Following lead: …" |
| `HonestyCounter` | `stats`, `rejected?` | "**63** pages read · **41** links verified · **7** rejected". "rejected" opens a small list (reason, quote, link). The reason is `r.detail ?? REASON[r.reason]`: `detail` is the plain-English one ("the page spells the name 'Paul Nushka', not Nuschke; we don't guess", 05 § Quote verification); older runs fall back to the short label |
| `PathItem` | `path`, `people`, `selected`, `onSelect` | Chain **You → Jordan → Maya**, each link a SourceChip; "Fit 94%"; the weakest-link line; the why sentence; badges: unsure, dormant tie, company |
| `SourceChip` | `edge` or `orgEvidence` | `{domain} · {relation}`. Hover shows the quote. Click opens `receiptUrl(url, quote)` (text fragment). Snippet evidence reads "LinkedIn · search result" and opens the URL as-is |
| `MessagePanel` | `path`, `messages`, `style`, `onStyle`, `onRegenerate(tone)`, `onEdit` | Tabs as above; Things to talk about is first; editable textareas; copy buttons; `flagged` words underlined in red with "check this" |
| `TalkingPoints` | `points` | Two lists: "With {B}" and "With {D}"; D points link to their hook source |
| `CardPanel` | `path`, `card?`, `onCreate` | "Create Path Card" → bridge link + copy + "Send to {B}" (`navigator.share` when available); shows the `Ladder` live |
| `Ladder` | `rung`, `vouch?` | Found ✓ → Confirmed ✓ → Vouched → Accepted, with the current rung highlighted; animates when it climbs |
| `FallbackPlan` | `fallback`, `targets`, `onTryTarget`, `onBack?` | "No warm path yet." then "Here's how to earn one with {D}" as the page's heading; a "Try another target" link beside the heading; the 3 steps with sources as equal cards; the other targets as a grid of equal cards under "Try another target"; "Tap more people" |
| `DebugOverlay` (P1) | `state` | Press `d`: run id, replay flag, step timings, tokens, rejected edges |

## Orbit view

The orbit replaces v2's separate research, confirm and ranking screens. It's the demo's centrepiece, so it gets real design time.

- **Layout** (1440 × 900 projector, browser at 110%): centre node (D): a 120 px circle with initials (or a photo, P1), then the name, `role · org` and a fit badge, plus a small "I know them" link that opens the KnowPopover for D.
- **Ring 1 (linked):** radius about 230 px, up to 14 chips. **Ring 2 (org, "at {org}"):** radius about 350 px, up to 18 chips, visually dimmer. Overflow shows a "+N more" chip that opens a list drawer.
- **Chip:** a pill about 168 × 44 px with avatar initials, the **name** in bold, and a sub-line (`panel · creatorweek.com` or `@handle`).
  - **Suggested** = an accent glow plus "We think you know them".
  - **Known** = filled accent with a check and closeness dots.
  - A dismissed suggestion loses the glow.
- **Placement:** fixed angle slots per ring. New chips take the next free slot in a spreading order (golden-angle sequence), so a stream of arrivals never bunches up. Chips never move once placed, except when a person upgrades from org to linked (animated move inward) or a merge removes a duplicate (fade out).
- **Motion:** chips fade and scale in over 250 ms. Thin lines join ring-1 chips to the centre. When you tap someone, an accent path draws from a **You** node (left edge) through the chip to D, over 600 ms using `stroke-dashoffset`. Respect `prefers-reduced-motion`.
- **Build:** HTML chips absolutely positioned over one SVG layer that holds the lines (HTML text renders better than SVG text). No physics engine and no graph library.
- **Accessibility:** chips are buttons in ring order; Tab moves through them, Enter opens the popover, `1` / `2` set closeness.
- **Narrow screens** (< 900 px): a grouped list ("Linked to Maya", "At Glow Recipe") instead of rings.

## Go deeper (D50): frontend to-do

The backend is done (route, events, types, Text StanLead); nothing below is built yet. Contracts: [04 § Routes](04-api-and-events.md#routes), [05 § Go deeper](05-pipeline.md#go-deeper-d50).

1. **Client API.** Add `goDeeper(runId, dId | undefined, onEvent, signal)` to `lib/client/api.ts`: `streamEvents(`${run(id)}/deeper`, dId ? { dId } : {}, onEvent, signal)`, like `findPaths`. The stream ends after `deeper.done`. Mock mode: no-op (no fixture yet). 409 means busy (a pass or ranking is running).
2. **"Go deeper" button on Results.** Show it when the best path's `score < 0.2` (the same `DEEPER_BELOW` as Text StanLead, exported from `lib/messaging/text.ts`), or there are no paths (beside the earn-a-link plan), and `snapshot.deeper` is absent; hide it after a pass. Label "Look one step further", sub-line "About 30 seconds. We search around the people next to {D}". While streaming: a spinner and the feed (the pass's `step.progress` lines have `step: "orbit"`). `deeper.started.around` are the ring-1 people being expanded: their chips can pulse. On `deeper.done`: "{added} more people one step further out" (or "Nobody new with a link we could prove"). A `path.ranked` (and `messages.ready`) before it, on a completed run, already replaced the paths: the reducer's existing cases handle them; nothing ends the run (no `run.started` / `run.completed` arrive). On a `ready` run (the button in the orbit, before Find my path) it only adds people; Find my path ranks as usual.
3. **Reducer (`app/state.ts`).** `addNear`: keep `via` and `depth` on the `Near` entry (`{ personId, ring, via, depth }`), and for `depth: 2` write the feed line as "{person} and {via's name}: {relation}", not "{person} and {D}". `edge.added` with `via`: the edge joins `personId` and `via`, not the target. `deeper.started` / `deeper.done` are new types (today they fall to `default`): track `deepening: boolean` and the last `deeper.done` counts. `Near.depth` must not change `ring` semantics: a ring-2 entry has `ring: "linked"`, so filter `depth === 2` out wherever ring 1 is meant (orbit ring 1, the narrow-screen "Linked to {D}" group, counts per ring).
4. **Orbit: ring-2 chips.** Draw a `depth: 2` person outside their `via` chip (same angle as `via`, larger radius, or a small satellite cluster), joined to `via` by a thin line, never to the centre; sub-line "{relation} {via first name}" from the edge between them (`relationLabel` in `lib/messaging/text.ts` reads the direction). Dimmer than ring 1, tappable with the same KnowPopover and `POST /api/run/:id/know` (unchanged). Narrow screens: a third group "One step further (via {name})". Overflow joins "+N more".
5. **PathItem renders 4 nodes.** The chain `You → Nicolas → Priya → Leonice` and its hops already render generically (`path.nodes.map`, `hops()`); two fixes: (a) the org receipt for a chain's shared-org hop: in `hops()`, `org` should also be `path.orgEvidence` when `path.kind === "chain" && path.orgLink === i` (hop index i = 1 is B–C, 2 is C–D); (b) a badge for `kind: "chain"`: "two introductions" (and `BADGE` gets the key). `ResultsScreen` already takes B as `nodes[1]`; add C as `nodes[2]` for a chain.
6. **MessagePanel: the second forwardable.** On a chain, `forwardable` is B's note to **C** (label "Note for {C}" instead of "Forward to {D}"), and `messages.forwardableToD` is C's note to D (a new tab or a second block in the same tab, "Note {C} can pass to {D}", with its own copy button). `MessageTab` / `MessageField` gain `"forwardableToD"`; regenerate returns it too. The ask tab's header reads "Ask {B} for an intro to {C}".
7. **Path Card (`PathCardView`).** Four nodes in the chain row already map generically; show `card.forwardableToD` under the forward when present ("{C} can pass this to {D}"), and the org receipt rule from item 5 (`kind === "chain" && orgLink === i`). `lib/og.ts` already takes B as `nodes[1]` for any path of 3+ nodes.
8. **Dev lab.** `app/dev/lab/format.ts` already prints the new events; `Lab.tsx` could show `forwardableToD` beside `forwardable`.

## Build my network from LinkedIn (D56): frontend handoff (Tim)

The web app can build her LinkedIn graph without touching LinkedIn: it asks her StanLead extension to do it, in her own browser, and shows progress. Backend and extension are done (D56; API in docs/04 § Routes, `/api/li/*`). What's left is UI.

**Where it goes:** one onboarding step after she gives her link ("Build my network from LinkedIn", skippable), and a settings entry ("Your LinkedIn network") that shows the same states later and lets her run it again.

**1. Is the extension installed?** The extension marks the StanLead app's own pages (a content script registered only on her StanLead base URL; it reads nothing on the page):

- `document.documentElement.dataset.stanleadExtension`: the extension's version, e.g. `"0.3.0"` (absent: not installed, or not set up for this server).
- `…dataset.stanleadLinkedin`: `"on"` | `"off"` ("Use my LinkedIn too").
- `…dataset.stanleadOwner`: `"set"` | `"missing"` (setup has her link).
- `…dataset.stanleadOwnerLink`: her setup link itself (D57; extensions built after Dec 6 only), so the People page can offer to link it when the app knows her by another link.
- A `stanlead:indexing` event on `window` while jobs run: `detail = { state: "idle" | "running" | "held" | "stopped", label, pages?, maxPages?, found?, queued }`.

The attribute appears at `document_idle`: check once on mount and again after ~1 s (or observe the attribute with a `MutationObserver`).

**2. States and copy.**

| State | Detect | Show |
|---|---|---|
| Extension missing | no `data-stanlead-extension` | "Get the StanLead extension to use your LinkedIn." + the load steps: 1) download `stanlead-extension.zip` (or build: `corepack pnpm ext:build`), 2) `chrome://extensions` → **Developer mode** → **Load unpacked** → the unzipped folder, 3) open the StanLead side panel and finish setup with the same link. Then a **Check again** button |
| Installed, not set up | `data-stanlead-owner="missing"` | "Open the StanLead side panel and finish setup (your link: {her link})." |
| LinkedIn off | `data-stanlead-linkedin="off"` | The notice (below), then "In the StanLead side panel: ⋯ → Edit setup → Use my LinkedIn too." |
| Ready | `on` + `set` | The notice with **Build my network** (her click is the consent; don't preselect) |
| Working | after the POST | `status.jobs[0].label` ("Reading your LinkedIn connections: 120 so far", "Indexing your network around Shopify: 3 of 5 pages"), counts `people[1]` / `people[2]`; "Keep this tab or the StanLead panel open; it reads one page every few seconds." |
| Done | no `jobs`, `recent[0].state === "done"` | "{people[1]} connections, {people[2]} people one step away. StanLead checks this graph first in every run." |
| Stopped | `recent[0].state === "failed"` | `recent[0].note` (e.g. LinkedIn showed a security check) + "Open LinkedIn yourself, then try again later." |

**The notice (D54 wording, show it before the button, every time she starts it from here):**

> LinkedIn's terms forbid automated browsing, even in your own account. If LinkedIn acts, it's your account that's affected. StanLead only reads, never clicks Connect, Message or Follow.

**3. Calls** (all `owner` = her link exactly as in setup; CORS allows the app's origin):

```ts
// Start: queues the connections sync; when it ends, her company and school are indexed (2nd degree) by itself.
await fetch(`/api/li/jobs`, { method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ owner, kind: "sync_connections", source: "onboarding" }) });
// → { ok, queued: true, job } or { ok, queued: false, why: "already queued" | "indexed recently" | caps, job? }: both mean "working on it / done".

// Progress: poll every 3 s while the step is on screen (stop when jobs is empty).
const s = await (await fetch(`/api/li/status?owner=${encodeURIComponent(owner)}`)).json();
// s = { people: { 1, 2, 3 }, links, lastSync?, lastIndex?, queued, running, jobs: JobView[], recent: JobView[] }
// JobView = { id, kind, state, keyword?, degree?, pages, maxPages, found, label, note?, … }
```

Optional, settings only: "Index around…" (an org, school or name) → `POST /api/li/jobs { owner, kind: "index", keyword, degree: 2 }`; a 3rd-degree variant is `degree: 3`. `GET /api/li/graph?owner=&q=Shopify` lists who she knows there (degree + bridges) if the settings page wants a preview.

**Rules for the UI:** never open linkedin.com from the web app; never send anything to LinkedIn; the job only runs while the StanLead app tab or the side panel is open in a browser with the extension; label everything from this graph "your LinkedIn".

## Receipts (`lib/client/receipt.ts`)

Clicking a source opens the page **scrolled to the quote, highlighted** (Chrome text fragments).

```ts
export function receiptUrl(url: string, quote: string): string {
  const words = quote.replace(/\s+/g, " ").trim().split(" ");
  const start = words.slice(0, 8).join(" ").replace(/[.,;:!?]+$/, "");
  const enc = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D");   // '-' must be escaped in fragments
  const base = url.split("#")[0];
  return `${base}#:~:text=${enc(start)}`;
}
```

- Use only the first 8 words, so quotes that passed the 90% fuzzy match still usually highlight.
- Snippet-only evidence (LinkedIn) links to the URL without a fragment.
- Unit-test the encoding of `-`, `,` and `&`, and a URL that already has a `#`.

## Voice

### Goal and voice notes: Web Speech (`components/VoiceButton.tsx`)

- `webkitSpeechRecognition` (Chrome) with `continuous: true` and `interimResults: true`; `stop()` when the button is released (D10). `lang` = the browser's locale.
- Used for the goal on Input and for voice notes in the KnowPopover.
- Chrome sends audio to Google's speech service, so it needs the internet. If recognition is unavailable or permission is denied, hide the mic and show a text field.
- **Only the transcript is sent to the server.**

```ts
const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
if (!SR) → render nothing; the parent shows a text field
const rec = new SR();
rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || "en-US";
let finalText = "";
rec.onresult = (e: any) => {
  let interim = "";
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    if (r.isFinal) finalText += r[0].transcript + " "; else interim += r[0].transcript;
  }
  onInterim((finalText + interim).trim());
};
rec.onerror = (e: any) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") setUnavailable(true); };
rec.onend = () => onFinal(finalText.trim());
// pointerdown / Space down: finalText = ""; rec.start()      pointerup / pointerleave / Space up: rec.stop()
```

### The vouch: recorded audio (`components/VouchRecorder.tsx`, on the Path Card)

- `navigator.mediaDevices.getUserMedia({ audio: true })` + `MediaRecorder`. **Requires HTTPS** (the hosted URL); `localhost` also works in dev, but a phone hitting a laptop's IP over http does not.
- Pick the MIME type with `MediaRecorder.isTypeSupported`, in order: `audio/webm;codecs=opus` (Chrome, Android), `audio/mp4` (iOS Safari), `audio/ogg`. Send it as the blob's type.
- **Tap to start, tap to stop** (hold-to-talk is awkward on phones), with a 15 s maximum and a countdown ring. Then play it back with Retake / Send.
- If the mic is denied, the vouch still works without audio (the level buttons alone).

## Path Card pages (`/c/[id]`)

Mobile-first (designed at 390 px wide), server-rendered from `GET /api/cards/:id`, with client components for the recorder and audio.

**Bridge view** (valid `?k=`):
1. "**Kay** is asking you for an intro to **Maya Lee** (Glow Recipe)."
2. The ask (`toB`), then the path with receipts ("You and Maya: panel at Creator Week 2025").
3. Four buttons: **Intro** · **Mention me** · **Advice only** · **Not now**.
4. A voice vouch for Intro and Mention me: "Say 10 seconds about Kay, for Maya."
5. After sending: "Thanks! Now send Maya this link:" with the target URL, copy, and `navigator.share`.

**Target view** (no token):
1. The ladder at the top.
2. "**Kay Brooks** would like to talk about {the goal, phrased for D}."
3. **How you're connected:** the path chain with source chips.
4. **Jordan's voice:** an audio player (when vouched), with "Jordan vouched for Kay on Dec 5".
5. The opener (`toD`) and **Things to talk about** (`withD`).
6. **Book a call**: `POST /accept`, then open `bookingUrl` (A's Stan Store) in a new tab. With no booking URL: "Kay will reach out. Reply to Jordan's message to say yes."

The card shows only the people on the path, public sourced facts, and A's own info. The id is random and unlisted.

**Media kit block (D45).** Both views get `card.creator` (absent on cards made before D45; render nothing then). Fields, all from the run, none written by a model:
- `name`, `handle?` (e.g. `@kaybeauty`), `platforms?` (e.g. `["YouTube", "TikTok"]`).
- `storeUrl?` (the Stan Store, `https://stan.store/<h>`) and `bookingUrl?` (same as `a.bookingUrl`).
- `offers?`: up to 3 `{ title, kind, price? }`, freebies last; `kind` is one of `digital product | coaching | course | community | membership | event | freebie`. Absent when the run read no offers.
- `audience?`: one line, who A's offers are for.
- `proof`: `{ label, url }[]` (≤ 6, may be empty): the verified links on the path and the places A shares with D, ready to show as source chips.

The target view is where it matters (D deciding whether to take the call); the demo card (`/c/demo`) carries a filled-in block.

## /chat: the chat in the web app (`app/chat/`, D55)

The extension's side-panel chat as a page of the app, for people without the extension (and for the demo on a projector). New files only: `app/chat/page.tsx` (route + metadata), `app/chat/Chat.tsx` (state, the turn, card buttons), `app/chat/cards.tsx` (one component per row), `app/chat/chat.css` (chat-only styles, all `sc-` prefixed) and the pure parts in `lib/client/chat.ts` (+ `chat.test.ts`), which mirror `extension/src/chat/model.ts`.

- **Look:** the page is a `.run` screen, so it takes the run tokens in both themes, `.card` panels, `.btn` buttons, `MiniBackdrop` and `TopBar` (logo → `/`, **New chat**, the theme toggle). Nothing in `globals.css` or `components/` changed.
- **Owner:** first visit asks one field, "Your StanLead link" (the same owner claim the extension uses; checked with `cleanOwner`, then by `GET /api/chat/hello`, which 400s on a bad one). Stored in `localStorage["stanlead.chat.owner"]`; "Chatting as … · Change" under the composer clears it. The conversation is `localStorage["stanlead.chat:<owner>"] = { chatId, items }` (newest 150 rows; every read and write in try/catch).
- **Greeting:** `GET /api/chat/hello` on load. Its text is the empty chat's heading and its suggestions lead the starter chips; with news it also adds a greeting row and nudge cards (once a day), like the panel.
- **A turn:** `POST /api/chat` (SSE) → `applyEvent` (one collapsible Working row per turn, cards, reply with suggestion chips, errors). The send button becomes **Stop** (aborts the stream; the server ends the turn).
- **Cards:** person (Save / Know well / Know a bit / Dismiss → `POST /api/chat/act`, `personAct` builds the body), path (**Write the messages** → act `messages`, the messages card is inserted under it; **Open** → `/?run=<runId>`, the results view), messages (Copy per message; **Make the Path Card** → `POST /api/cards`, then **Open the Path Card** opens its `/c/<id>?k=…` link; **Open the run**), nudge.
- **Browser tools:** the page can't browse. On a `client_tool` it answers `POST /api/chat/tool-result` with an error the model turns into "That needs the StanLead extension: install it to let me browse and check LinkedIn", and shows an install hint card (once per turn). It reads `data-stanlead-extension` on `<html>` (set by the extension's content script) to word the error; handing the job to the extension needs a job route that isn't on main yet.
- **Linking it (Tim's call):** `/chat` and `/people` link each other (D57); neither is linked from the input or run screens yet. The simplest is a `<Link href="/chat" className="btn btn-outline btn-sm">Chat</Link>` as a `TopBar` child there.

## /people: goals, leads and her network (`app/people/`, D57)

One page for everything StanLead keeps for her. Files: `app/people/page.tsx`, `app/people/People.tsx`, `app/people/people.css` (`pp-` prefixed), pure parts in `lib/client/people.ts` (+ test). A `.run` screen like `/chat` (run tokens, `.card`, `.btn`, `MiniBackdrop`, `TopBar` with a **Chat** link); `/chat`'s top bar links back with **People**. Works at 390 px (tabs scroll sideways, filters wrap).

- **Owner:** the same `localStorage["stanlead.chat.owner"]` as `/chat`, so it opens straight to her; one field when it's empty. The line under the heading: "As github.com/you · Also you: linkedin.com/in/you · Also me… · Change". **Also me…** links another link of hers (`POST /api/crm/aliases`), so the chat (keyed by the link she typed) and the extension (keyed by its setup link) share one network. When the extension marks `data-stanlead-owner-link` and that link isn't hers yet, a card offers **Link this identity** in one click.
- **Tabs** (`?tab=goals|leads|network|extension`): **Goals** (`GET /api/crm/goals`): runs grouped by goal (same words), in Running now / Done / Didn't finish; each shows status, date, targets, the best path as a chain, **Open run** (`/?run=<id>`), **Path Card** (`/c/<id>`) when one exists for that goal, and the earlier runs of the same goal. **Leads**: `wantToMeet` or unconfirmed `suggested` people, with the goal they came from (the Smart Scout note, else a run that has them as a target), up to 2 receipts (text-fragment links), and **Met them** (contacted + closeness 1), **Keep** / **Not anymore**, **Dismiss** / **Delete**, **Open source**. **Network**: everyone, with counts (people, known, updates, her LinkedIn 1st/2nd from `/api/li/status`), search (name, org, headline, note, tags), filters (closeness, tag, source), an inline closeness select, **Edit note & tags**, **Contacted today**, receipts and the last two weeks' nudges, **+ Add someone** (name, org, link, closeness or want to meet → `POST /api/crm/save`); 60 at a time. **Add from extension**: without the extension, the install steps (download from `/api/extension` when the server has a build, else `corepack pnpm ext:build`; Load unpacked; finish setup with this link) and **Check again**; with it, "Save on any profile" and a live **Recently saved** list.
- **Live:** while the tab is visible the page re-reads people every 5 s (a new person is marked **New** for a minute, with a toast), runs every 15 s (5 s while one is active) and the LinkedIn counts every 10 s with the extension (and on each `stanlead:indexing` event). No model calls.

## Visual design (for Best Design)

**Colours and outlines: D63.** One palette from #594DE5, defined in `dev/brand/palette.md` (the source of truth) and once in `app/globals.css`, light and dark (dark follows the system unless the user picked a theme). Components use tokens only: `--accent` fills with `--on-accent` text for primary buttons, active pills and selected tabs; `--accent-text` for accent-coloured text and links. Cards: 1px `--line` and a soft shadow; controls: 1.5px `--line`, `--accent` with an `--accent-soft` ring on focus; no ink outlines or hard offset shadows. `scripts/contrast.ts` checks every text pair for WCAG AA in both themes. Older notes below that name pink, yellow paper, ink outlines or hex values are superseded.

**Was D34: halftone and an NPC talk scene.** Paper yellow and cream with ink outlines, hard offset shadows and CSS-only halftone dots (card shadows, page corners, skeleton sheen, dividers). Fonts: Inter body, Nunito for bubbles and replies, Baloo 2 for shout words and titles. Every question is asked in a full-screen talk scene (`components/talk/TalkScene.tsx`): halftone shout word behind, the toon guide (`Npc.tsx`) on the left (above on phones), a boiling speech bubble that types its line 30 ms a letter, then the answer field and quick-reply chips (number keys), with earlier answers above as reply bubbles you can click to edit. Back/Next, Enter = next, Shift+Enter newline, Alt+←/→. State lives in the pure reducer `lib/client/dialogue.ts` (jump-and-return, `dependsOn` invalidation, free text parsed into picks). The know overlay, the "Know anyone at {org}?" booster and the vouch use the same scene; orbit and results get a small guide with a one-line hint. Contrast: ink on paper 11.8:1, muted on page 5.8:1, accent on cream 4.8:1. Under reduced motion it all stands still. The rules below from D32/D33 still hold for layout, copy, limits and evidence; colours and the "white page" are replaced.

Restyled in D32: calm, modern and grid-based, like a good consumer product. A white page, one sans (Inter, self-hosted by `next/font`), a restrained type scale, hairline borders and soft shadows, consistent radii, an 8 px spacing scale and one centred container. Fewer elements per screen, one clear primary action.

- **Layout:** every screen sits in `.page` (max 1280 px, gutters 16 / 24 / 40 px). App screens share a sticky top bar (`TopBar`): logo left, the goal as a compact search pill in the middle (tap it for a new goal), actions right. One layout pattern per screen type: Orbit = tabs, then the orbit beside a sticky 360 px action panel, then two equal cards (boosters, sources checked); Results = a 5/7 grid with the messages and Path Card in a sticky panel; no-path = header, three equal step cards, a grid of other targets. Cards in a row are equal height.
- **Type:** Inter only. Page titles 28–36 px semibold, section titles 22 px semibold, card titles 18–20 px, body 16 px. Nothing extrabold, nothing oversized.
- **One accent colour** (`--accent`, #594DE5), used sparingly: the chosen path, known chips, the ladder's current rung, active pills and the primary button (plus the logo). Selection elsewhere is an accent outline; secondary actions are outlined or plain text buttons.
- **Evidence is always visible:** every claim has a source chip next to it. Public sources are green "✓ domain · relation" pills; the user's own data (D29) is a grey pill with a person icon, never green.
- **Calm progress:** while research runs, one line under the top bar ("Finding people around them… · Step 3 of 4") with a thin bar; no pulsing dots. The honesty counter is one quiet line (pages read · links verified · rejected). Loading states are skeletons, not spinners.
- **Short copy:** short labels, one-line helper text, obvious next action. The fit score reads "94% match".
- **Phones:** Find my path sits in a bar pinned to the bottom; the KnowPopover is a bottom sheet; the orbit is a grouped list below 900 px.
- **Motion (D33, GSAP via `components/motion.ts`):** screens fade in; people stagger in (fade, scale) as they arrive and again on a target switch; path cards rise in; the progress bar eases to each step; counters count up; buttons squeeze on press; message tabs cross-fade; example cards tilt toward the pointer. Opacity and transform only, 150–400 ms. Under `prefers-reduced-motion` nothing moves and the final state shows.
- **Goal suggestion:** while the goal field is empty and unfocused, an iMessage-style typing bubble, then an example goal typed out, held, deleted, next. Focus or typing stops it; Tab or a click takes the example shown. Examples cover any goal (`components/Examples.tsx`); three example cards rotate through them and type the goal in when picked.
- **Person-first examples:** the person reaching a business, an organisation or another person (a contractor or agency, a lawyer or therapist, a job intro, an investor or mentor, a podcast, a brand deal). Never finding customers, clients or leads.
- **Name optional (D48, for Tim):** the input can drop the name question when a link is present: send `profile: { links: [url] }` (no `name`) and step 1 reads the name from the page ("Reading your page… you're Erin Treloar" in the feed). The API rejects a profile with neither ("Give a name or a link").
- **Anyone you know here? (D49, for Tim):** the input can add an optional "Anyone you already know in this area?" field (up to 10 full names, 80 characters each) and send them as `knows: [{ name, closeness? }]` on `POST /api/run`; StanLead searches each against every target and taps a match it can link with a checked source. The tap is server-side (`applyKnow` emits no event), so phase 2 already uses it; to show the chip as tapped, the UI marks a person tapped when a feed line reads "Tapped {name}: you said you know them".
- **Input layout:** the goal, name and about fields and the links toggle sit in one card. Under "Add your links" a quiet line says why: "So we can write in your voice and spot people you've worked with". The submit button sits on its own, centred under the card (full width on phones).
- **Hover states:** a springy lift on cards, the example icon pops like a sticker, a "Use this goal →" caption slides in (always shown on touch), and path arrows nudge. A faint dot grid sits behind the hero. Transform and opacity only, and none of it under reduced motion.
- **Goal autocomplete:** while the user writes, grey ghost text after the caret suggests how the goal could go on (`lib/client/suggest.ts`, curated, no network). Tab or → at the end takes it, Esc dismisses it, typing narrows it. Screen readers hear "Press Tab to accept the suggestion" and the ghost text itself is hidden from them.
- **Character limits** (`components/CharLimit.tsx`, matching `lib/schemas.ts`): goal 500, name 100, about 200, know-a-name 80. A counter shows from 80% ("430 / 500"). Extra characters are blocked and a paste keeps what fits. A rejected insert shakes the counter, turns it red for a moment and announces "Limit reached: N characters" politely. Under reduced motion it turns red without shaking.
- **Skeletons** stand in for anything still loading, sized like the content: target tabs, orbit chips, path cards while ranking, messages, the Path Card ladder, the rejected list.
- **Projector sizes:** body text at least 16 px, chip names at least 15 px, path names at least 20 px. At 1440 × 900 (and 110% zoom) the tabs, the orbit and the action panel fit without scrolling; the boosters and sources checked sit below.
- **Contrast:** every text colour pair meets WCAG AA in both themes, checked by `scripts/contrast.ts` (e.g. white on accent 5.8:1, accent-text on bg 6.3:1, muted on bg 6.1:1). One focus ring everywhere (`:focus-visible`, ink), except text fields, which show focus with a soft background and the caret.

```css
/* Values: dev/brand/palette.md (light shown; dark in the same file). */
:root {
  --accent: #594DE5;  --accent-strong: #4638C9;  --accent-soft: #EEECFD;  --accent-text: #4F43D6;  --on-accent: #FFFFFF;
  --bg: #F6F6FB;  --surface: #FFFFFF;  --soft: #EFEEF8;  --ink: #16142B;  --muted: #5D5A73;  --line: #E1E0EE;
  --ok: #13733A;  --ok-soft: #E8F5EC;  --warn: #A14A07;  --warn-soft: #FDF2E2;  --err: #D12B1F;
  --radius: 20px;  --radius-sm: 14px;  --page: 1280px;
  --shadow: 0 1px 2px rgb(0 0 0 / .04), 0 2px 8px rgb(0 0 0 / .05);
}
```

Shared classes in `app/globals.css`: `.page`, `.card`, `.card-raised`, `.btn` (+ `-primary`, `-ink`, `-outline`, `-ghost`, `-sm`, `-lg`), `.field`, `.label`, `.skeleton`, `.hover-lift`. The mark and top bar are in `components/Brand.tsx`.
