# 06 · Frontend

The whole app is a single page whose screen is chosen by one `useReducer` state machine fed by SSE events. Reloading the page restores the screen from `GET /api/run/:id`.

## Screens and states

![Frontend states · 5 screens, 2 side states](images/image4.png)

```
Input ──▶ Researching ──▶ Confirming ──▶ Ranking ──▶ Results
  ▲          │    ▲                         ┊              │
  │   0 paths▼    │names given              ┊ fatal error  │
  │       No paths (brain-dump)             ▼              │
  │                                       Error (offer     │
  │                                        cached demo)    │
  └──────────────────── new goal ──────────────────────────┘
```

"Error" is only reached on a fatal failure (model access). Recoverable errors appear as a small note in the research feed and don't change the screen.

| Screen | What's on it | Key interactions | Entered on |
|---|---|---|---|
| **Input** | A large mic button, a goal field (shows words as they're spoken), a collapsible "About you" with name and links | Hold to speak or type; Enter starts the run | Load, "New goal" |
| **Researching** | Left: target spec chips (editable). Right: a feed of `step.progress` lines with site icons and links. Below: candidate cards appearing as they're found. Top: a thin progress strip of the 8 steps | Edit a chip to re-run step 3; click a source to open it | Submit |
| **No paths** (side state) | "No public bridge found yet. Name up to 10 people you know well." Mic + text list | Speak or type names, then Continue | `confirm.request` with `emptyState` |
| **Confirming** | A stack of 3–8 confirmation cards | Know well / Know a bit / Don't know; hold to record a note; Continue | `confirm.request` |
| **Ranking** | The path graph animates as edges join up: A on the left, Ds on the right, bridges in between | None (2–15 s, shown for at least 1.2 s) | Continue pressed |
| **Results** | Top 5 path cards; selecting one opens the message panel on the right | Copy, regenerate, edit inline, send (P1) | `path.ranked` |
| **Error** (side state) | "Model access failed", with a button that loads the cached demo | Use cached demo, Retry | Fatal `error` |

## State (`app/state.ts`)

```ts
type Screen = "input" | "researching" | "nopaths" | "confirming" | "ranking" | "results" | "error";

type FeedLine = { seq: number; step: StepId; message: string; url?: string; domain?: string; kind: "info" | "edge" | "warn" };

type UIState = {
  screen: Screen;
  runId?: string; replay: boolean; lastSeq: number;
  profile: Profile; goal: string;
  spec?: TargetSpec; specDirty: boolean;
  feed: FeedLine[];                              // capped at 200
  steps: Record<StepId, { status: "idle" | "running" | "done" | "partial"; ms?: number }>;
  candidates: Candidate[];
  people: Record<string, Person>; edges: Edge[];
  cards: ConfirmCard[];
  answers: Record<string, { knows?: boolean; closeness?: 1 | 2 | 3; voiceNote?: string }>;
  paths: Path[]; selectedPathId?: string;
  messages: Record<string, Messages & { flagged?: string[] }>;
  errors: { step?: StepId; message: string }[];
  fatal?: string;
  debug: DebugInfo[];
};
```

## Reducer

```ts
function reducer(s: UIState, a: Action): UIState {
  switch (a.type) {
    case "submit":
      return { ...initial, profile: a.profile, goal: a.goal, screen: "researching" };

    case "event": {
      const e = a.event;
      if (e.seq <= s.lastSeq) return s;           // duplicate after a reconnect
      const n = { ...s, lastSeq: e.seq };
      switch (e.type) {
        case "run.started":       return { ...n, runId: e.runId, replay: e.replay };
        case "spec.ready":        return { ...n, spec: e.spec, specDirty: false };
        case "step.started":      return { ...n, steps: { ...n.steps, [e.step]: { status: "running" } } };
        case "step.progress":     return { ...n, feed: [...n.feed, toLine(e)].slice(-200) };
        case "step.completed":    return { ...n, steps: { ...n.steps, [e.step]: { status: e.partial ? "partial" : "done", ms: e.ms } } };
        case "candidate.found":   return { ...n, candidates: upsertBy(n.candidates, e.candidate, c => c.person.id) };
        case "candidate.removed": return { ...n, candidates: n.candidates.filter(c => c.person.id !== e.personId) };
        case "edge.found":        return { ...n, edges: [...n.edges, e.edge], people: { ...n.people, ...byId(e.people) },
                                           feed: [...n.feed, edgeLine(e)].slice(-200) };
        case "people.merged":     return applyMerge(n, e);
        case "confirm.request":   return { ...n, cards: e.cards, screen: e.emptyState ? "nopaths" : "confirming" };
        case "path.ranked":       return { ...n, paths: e.paths, people: { ...n.people, ...e.people },
                                           selectedPathId: e.paths[0]?.id, screen: "results" };
        case "messages.ready":    return { ...n, messages: { ...n.messages, [e.pathId]: { ...e.messages, flagged: e.flagged } } };
        case "debug":             return { ...n, debug: [...n.debug, e.detail].slice(-500) };
        case "error":             return e.recoverable
                                    ? { ...n, errors: [...n.errors, e], feed: [...n.feed, warnLine(e)].slice(-200) }
                                    : { ...n, fatal: e.message, screen: "error" };
        default:                  return n;
      }
    }

    case "answer":        return { ...s, answers: { ...s.answers, [a.personId]: { ...s.answers[a.personId], ...a.patch } } };
    case "confirmSubmit": return { ...s, screen: "ranking" };
    case "selectPath":    return { ...s, selectedPathId: a.id };
    case "editSpec":      return { ...s, spec: a.spec, specDirty: true, candidates: [] };
    case "editMessage":   return { ...s, messages: { ...s.messages, [a.pathId]: { ...s.messages[a.pathId], [a.field]: a.text } } };
    case "hydrate":       return fromSnapshot(a.snapshot);
    case "reset":         return initial;
  }
}
```

### Side effects (in `page.tsx`, not the reducer)

| Trigger | Effect |
|---|---|
| `submit` | `streamEvents("/api/run", { profile, goal, mode }, dispatch)` |
| `run.started` received | `history.replaceState(null, "", "/?run=" + runId)` |
| `editSpec` (debounced 800 ms) | Abort the current stream, then `streamEvents("/api/run/:id/rerun", { fromStep: "candidates", spec })` |
| Brain-dump Continue | `streamEvents("/api/run/:id/rerun", { fromStep: "circles", extraNames })` |
| `confirmSubmit` | Build `confirmations` from `answers` (only answered cards), then `streamEvents("/api/run/:id/confirm", …)` |
| `path.ranked` while on Ranking | Hold the switch to Results until the Ranking screen has been visible for at least **1.2 s**, so the graph animation is seen in the demo |
| Stream ends without a terminal event | Reconnect via `/api/run/:id/events?after=lastSeq` (up to 3 tries) |
| Page load with `?run=` | `GET /api/run/:id`, `hydrate`, then reattach if the run is still in progress |
| Page load with `?demo=label` | `GET /api/demo/:label`, pre-fill profile and goal |
| Page load with `?live=1` | Send `mode: "live"` on submit |
| Opening path 4 or 5 with no messages | `POST /api/messages { runId, pathId }` |

## Components

| Component | Props | Notes |
|---|---|---|
| `GoalInput` | `onSubmit(profile, goal)`, `initial?` | Enter submits; Shift+Enter adds a newline. Profile remembered in `localStorage` |
| `VoiceButton` | `onInterim(text)`, `onFinal(text)`, `size: "lg" \| "sm"` | Web Speech wrapper, hold to talk, shows words as they're recognised, falls back to text |
| `StepStrip` | `steps` | 8 dots with labels; a partial step gets a small clock icon |
| `SpecChips` | `spec`, `onChange(spec)` | Roles and organisations as removable chips, plus an add field |
| `ResearchFeed` | `lines: FeedLine[]` | Auto-scrolls unless the user scrolled up. Each line has a site favicon (`https://{domain}/favicon.ico`, letter avatar on error) and the page domain |
| `CandidateCard` | `candidate` | Name, role, org, fit bar, source chip |
| `ConfirmCard` | `card`, `answer`, `onAnswer(patch)` | See below |
| `BrainDump` | `onSubmit(names)` | Mic + list of up to 10 names |
| `PathGraph` | `people`, `edges`, `paths` | Column layout in SVG: A left, Bs middle, Ds right. Links draw in with `stroke-dashoffset`. Skip it if time is short; the path cards carry the demo |
| `PathCard` | `path`, `people`, `selected`, `onSelect` | Horizontal chain **You → Jordan → Maya**. Each link is a `SourceChip` showing the relation. Shows "Fit 94%", the weakest-link line, the "why" sentence and any "unconfirmed" / "you seemed unsure" label |
| `SourceChip` | `edge` | `{domain} · {relation}`. Hover shows the quote; click opens the source. Company links read "works at {org}" |
| `MessagePanel` | `path`, `messages`, `onRegenerate(tone)`, `onEdit` | Three tabs (To Jordan / Forwardable / To Maya), editable text areas, copy buttons, tone toggle. `flagged` words are underlined in red with "check this" |
| `DebugOverlay` | `state` | Press `d`. Run id, replay flag, steps with timings, token counts, cache-hit rate, rejected edges |

### ConfirmCard

Each card shows:
- the name and headline
- 1–2 evidence chips, each linking to the source page ("co-hosted Creator Hours ep. 41")
- "Leads to: Maya L. (Glow Recipe)"
- three buttons: **Know well**, **Know a bit**, **Don't know**
- a hold-to-talk mic for an optional voice note, about 10 seconds; the transcript appears under the buttons and can be edited

Keyboard: `1` / `2` / `3` for the three buttons, hold `Space` to record, `Enter` for Continue. Choosing "Don't know" collapses the card.

## Voice capture (`components/VoiceButton.tsx`)

- Uses the browser's built-in speech recognition (`webkitSpeechRecognition` in Chrome) with `interimResults: true`, so words appear while the user speaks. `continuous: true`, stopped when the button is released ([D10](03-architecture.md#design-decisions-log)). `lang` = the browser's locale.
- The same component handles the goal input on the first screen and the voice notes on the cards.
- Chrome sends audio to Google's speech service, so it needs network access; the Wi-Fi fallback is the phone hotspot.
- If speech recognition is unavailable (another browser, or permission denied), the mic hides and a text field appears instead.
- **Only the transcript is sent to the server, never audio.**

```ts
const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
if (!SR) → render nothing; the parent shows a text field

const rec = new SR();
rec.continuous = true;
rec.interimResults = true;
rec.lang = navigator.language || "en-US";

let finalText = "";
rec.onresult = (e: any) => {
  let interim = "";
  for (let i = e.resultIndex; i < e.results.length; i++) {
    const r = e.results[i];
    if (r.isFinal) finalText += r[0].transcript + " ";
    else interim += r[0].transcript;
  }
  onInterim((finalText + interim).trim());
};
rec.onerror = (e: any) => {
  if (e.error === "not-allowed" || e.error === "service-not-allowed") setUnavailable(true);
};
rec.onend = () => onFinal(finalText.trim());

// pointerdown (or keydown Space on the focused button): finalText = ""; rec.start()
// pointerup / pointerleave (or keyup Space):            rec.stop()  → onend fires after the last result
```

- The first `start()` must come from a user gesture; that's when Chrome asks for mic permission. Grant it ahead of the demo.
- While recording, show a pulsing ring (CSS only; no audio analysis, since no audio is captured by the page).

## Visual design (for Best Design)

- **One accent colour**, used only for the chosen path and the primary button. Everything else is neutral.
- **Evidence is always visible** as a small "source" chip next to each claim. This is the product's main promise, so the design should make it obvious.
- **Motion only where it carries meaning:** feed lines fade in, path links draw in as they're confirmed.
- **Design for a 1440 px projector:** body text at least 16 px, path names at least 20 px.

### Tokens

```css
:root {
  --bg: #FAFAF7;  --surface: #FFFFFF;  --ink: #16181D;  --muted: #6B7280;  --line: #E5E7EB;
  --accent: #4F46E5;          /* chosen path + primary button only */
  --ok: #16A34A;  --warn: #D97706;
  --radius: 12px;  --shadow: 0 1px 2px rgb(0 0 0 / .06);
  --font: Inter, system-ui, sans-serif;  --mono: ui-monospace, SFMono-Regular, Menlo, monospace;
}
/* body 16–18px; path names 20–24px; quotes in --mono at 14px */
```

### Layout notes

- **Researching:** two columns at 1440 px (spec chips 30%, feed 70%), candidate cards in a row underneath. Stack to one column under 900 px.
- **Results:** path cards 40% on the left, message panel 60% on the right.
- Keep every screen free of scrolling at 1440 × 900 with the browser at 110% zoom; that's what the projector shows.
