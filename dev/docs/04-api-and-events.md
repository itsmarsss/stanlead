# 04 · API, types and events

A run happens in two streamed phases split by the confirmation step: `POST /api/run` streams steps 1–6 and ends with a `confirm.request` event; `POST /api/run/:id/confirm` streams steps 6–8. Every event carries `seq` and `t` (milliseconds since the run started), so a replay can reproduce the original timing.

## Routes

| Method + path | Body | Response | Notes |
|---|---|---|---|
| `POST /api/run` | `{ profile, goal, mode?: "auto" \| "live" \| "replay" }` | SSE: steps 1–6 | `auto` (default) replays if a cached run exists for the same (profile, goal), otherwise live. `replay` returns 404 if nothing is cached |
| `POST /api/run/:id/rerun` | `{ fromStep: "candidates", spec: TargetSpec }` or `{ fromStep: "circles", extraNames: string[] }` | SSE: new phase 1 from that step | Aborts any phase 1 already running. `circles` is the brain-dump, allowed once per run |
| `POST /api/run/:id/confirm` | `{ confirmations: Confirmation[] }` | SSE: steps 6–8 | 409 if the run isn't `awaiting_confirm` or `expired` |
| `GET /api/run/:id/events?after=N` | — | SSE | Re-attach after a dropped connection |
| `GET /api/run/:id` | — | `RunSnapshot` JSON | Reload, debugging |
| `POST /api/messages` | `{ runId, pathId, tone?: "casual" \| "formal" }` | `Messages` JSON | Regenerate messages for one path (also used for paths 4–5 on first open) |
| `POST /api/run/:id/pin` | `{ label }` | `{ ok: true }` | Pins a completed run as a demo |
| `GET /api/demo/:label` | — | `{ profile, goal }` | Used by `/?demo=<label>` |
| `GET /api/mock-run` | — | SSE | Streams `eval/fixtures/demo-trace.jsonl` with its timings. For frontend work before the backend exists |

### Input validation (zod, on every body)

- `goal`: 5–500 characters, trimmed.
- `profile.name`: 1–100 characters. `profile.links`: at most 5, each a valid `http(s)` URL. `profile.bio`: at most 500 characters.
- `confirmations`: at most 8, each `personId` must be one of the run's cards.
- `voiceNote`: at most 1,000 characters.

## Core types (`lib/types.ts`)

```ts
type Profile = { name: string; links: string[]; bio?: string };

type Goal = { intent: string; domain: string; constraints: string[] };

type Person = {
  id: string;              // stable id after resolution, e.g. "maya-lee@glow-recipe"
  name: string; aliases: string[];
  headline?: string; org?: string; urls: string[];
  orgEvidence?: { url: string; quote: string };   // proof B works at org (company paths)
};

type Mention = {           // one sighting of a person on one page, before resolution
  mid: string; name: string; org?: string; role?: string; url: string; quote: string;
};

type Relation = "cofounded" | "worked_with" | "same_team" | "hosted" | "guest_of"
  | "coauthored" | "sponsored" | "collaborated" | "invested_in" | "mentored" | "other";

type Edge = {
  id: string; from: string; to: string;          // Person ids (mention ids before step 5)
  relation: Relation;
  evidenceUrl: string; evidenceQuote: string;    // quote verified to exist on the page
  pageDate: string | "unknown";
  confidence: number;                            // 0-1, relation weight × recency
  foundVia: string[];                            // query ids that surfaced the page (debug)
};

type TargetSpec = {
  roles: string[]; orgTypes: string[]; exampleOrgs: string[];
  queries: string[]; queryIntent: string[]; mustHave: string[]; why: string;
};

type Candidate = { person: Person; fit: number; fitReason: string; sourceUrl: string };

type ConfirmCard = {
  personId: string; name: string; headline?: string;
  evidence: Edge[];         // 1–2 strongest A–B edges, shown as chips
  leadsTo: string[];        // which Ds this person bridges to, e.g. "Maya Lee (Glow Recipe)"
};

type Confirmation = { personId: string; knows: boolean; closeness?: 1 | 2 | 3; voiceNote?: string };

type ParsedNote = {
  closenessAdjust: -1 | 0 | 1;
  sharedContext: string;     // <= 12 words
  lastContact: "recent" | "this_year" | "years_ago" | "unknown";
  willingToAsk: boolean;
};

type Path = {
  id: string;
  kind: "known" | "direct" | "company" | "two_hop";
  nodes: string[];           // [A, D] | [A, B, D] | [A, B, C, D]
  edges: Edge[];
  fit: number; linkStrengths: number[]; score: number;
  weakest: { index: number; label: string };   // "Jordan → Maya, panel at Creator Week 2025"
  flags: ("unconfirmed" | "unsure")[];
  why: string;               // one-sentence explanation shown on the card
};

type Hook = { hook: string; url: string; date: string | "unknown" };

type Messages = { toB?: string; forwardable?: string; toC?: string; toD: string; subjectLine?: string };

type StepId = "profile" | "spec" | "candidates" | "circles" | "paths" | "confirm" | "rank" | "messages";

type RejectedEdge = {
  url: string; from: string; to: string; quote: string;
  reason: "quote_not_found" | "name_missing" | "names_far_from_quote" | "self_edge" | "quote_too_short";
};
```

## SSE events (`lib/events.ts`)

```ts
type RunEvent = { seq: number; t: number } & (
  | { type: "run.started"; runId: string; replay: boolean; phase: 1 | 2 }
  | { type: "step.started"; step: StepId; label: string }
  | { type: "step.progress"; step: StepId; message: string; url?: string }
  | { type: "spec.ready"; spec: TargetSpec }                          // fills the editable chips
  | { type: "candidate.found"; candidate: Candidate }
  | { type: "candidate.removed"; personId: string; reason: string }
  | { type: "edge.found"; edge: Edge; people: Person[] }
  | { type: "people.merged"; into: string; from: string[] }           // UI collapses duplicates
  | { type: "step.completed"; step: StepId; summary: string; ms: number; partial?: boolean }
  | { type: "confirm.request"; cards: ConfirmCard[]; emptyState?: boolean }
  | { type: "path.ranked"; paths: Path[]; people: Record<string, Person> }
  | { type: "messages.ready"; pathId: string; messages: Messages; flagged?: string[] }
  | { type: "debug"; kind: "llm" | "search" | "page"; detail: DebugInfo }  // debug overlay only
  | { type: "run.completed" }
  | { type: "error"; step?: StepId; message: string; recoverable: boolean }
);

type DebugInfo = {
  tag: string; cache: boolean; ms?: number; model?: string;
  inTok?: number; outTok?: number; url?: string; query?: string;
};
```

| Event | Emitted by | What the UI does with it |
|---|---|---|
| `run.started` | API route / replay | Stores `runId`, puts `?run=` in the URL |
| `step.started` / `step.completed` | runner | Step progress strip; `partial: true` shows a small "time limit" mark |
| `step.progress` | every step | One line in the research feed, with favicon and link |
| `spec.ready` | step 2 | Shows the role and org chips |
| `candidate.found` / `.removed` | step 3 | Candidate cards appear (only after scoring, so they never vanish) |
| `edge.found` | step 4 | Feed line "Jordan Park ↔ Maya Lee · creatorweek.com"; builds the graph for the Ranking screen |
| `people.merged` | step 5 | Collapses duplicate names already on screen |
| `confirm.request` | step 6 | Switches to the Confirming screen (or the brain-dump if `emptyState`) |
| `path.ranked` | step 7 | Switches to Results |
| `messages.ready` | step 8 | Fills the message panel for that path |
| `debug` | llm / search / fetchPage | Debug overlay only. Stored, but **not re-emitted during replay** |
| `error` | any | Recoverable: small note in the feed. Fatal: Error screen with "Use cached demo" |

A stream ends after `confirm.request` (phase 1), `run.completed` (phase 2), or a fatal `error`.

## Server: streaming a run

```ts
// app/api/run/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = RunRequest.parse(await req.json());
  const handle = await startOrReplay(body);     // creates the RunHandle and starts the runner (not awaited)
  return sseFrom(handle, -1, req.signal);
}
```

```ts
// lib/sse.ts
const TERMINAL = new Set(["confirm.request", "run.completed"]);

export function sseFrom(h: RunHandle, after: number, signal: AbortSignal) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (s: string) => { try { ctrl.enqueue(enc.encode(s)); } catch {} };
      const unsub = h.subscribe(after, ev => {
        send(`id: ${ev.seq}\ndata: ${JSON.stringify(ev)}\n\n`);
        if (TERMINAL.has(ev.type) || (ev.type === "error" && !ev.recoverable)) close();
      });
      const ping = setInterval(() => send(`: ping\n\n`), 15_000);   // stops proxies and hotspots from cutting the connection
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

`GET /api/run/:id/events?after=N`: if the run is in the registry, `sseFrom(handle, N, signal)`. If not, stream the stored `run_events` rows with `seq > N` immediately, then close.

## Client: reading SSE from a POST (`lib/client/sse.ts`)

The client reads the stream with `fetch` and a `ReadableStream` reader, not `EventSource`, which only supports GET. Each frame is `data: <json>\n\n`.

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

**Reconnect:** if the stream ends without a terminal event, wait 1 s and call `GET /api/run/:id/events?after=<lastSeq>`. Try up to 3 times, then show "Connection lost — Retry". The reducer ignores any event whose `seq` it has already seen, so overlapping replays are harmless.

## Sample event trace (demo run, phase 1, shortened)

This is also the content of `eval/fixtures/demo-trace.jsonl`, which `/api/mock-run` streams. The frontend should be built against it before the backend exists.

```jsonl
{"seq":0,"t":0,"type":"run.started","runId":"r_7Kq","replay":false,"phase":1}
{"seq":1,"t":2,"type":"step.started","step":"profile","label":"Reading about you"}
{"seq":2,"t":640,"type":"step.progress","step":"profile","message":"Reading kaybeauty.com","url":"https://kaybeauty.com/about"}
{"seq":4,"t":3110,"type":"step.completed","step":"profile","summary":"Beauty creator, 40k on YouTube","ms":3108}
{"seq":5,"t":3112,"type":"step.started","step":"spec","label":"Working out who can say yes"}
{"seq":6,"t":9870,"type":"spec.ready","spec":{"roles":["Creator Partnerships Manager","Influencer Marketing Lead"],"orgTypes":["indie skincare brand"],"exampleOrgs":["Glow Recipe","Youth To The People","Topicals"],"queries":["Glow Recipe creator partnerships team"],"queryIntent":["Creator Partnerships Manager @ Glow Recipe"],"mustHave":[],"why":"Mid-size brands run creator deals in-house"}}
{"seq":7,"t":9880,"type":"step.completed","step":"spec","summary":"3 roles, 8 orgs, 9 searches","ms":6768}
{"seq":8,"t":9890,"type":"step.started","step":"candidates","label":"Finding people who can say yes"}
{"seq":9,"t":10400,"type":"step.progress","step":"candidates","message":"Found Maya Lee, Creator Partnerships at Glow Recipe","url":"https://example.com/glow-recipe-team"}
{"seq":17,"t":24050,"type":"candidate.found","candidate":{"person":{"id":"maya-lee@glow-recipe","name":"Maya Lee","aliases":["Maya L."],"org":"Glow Recipe","headline":"Creator Partnerships, Glow Recipe","urls":["https://example.com/glow-recipe-team"]},"fit":0.94,"fitReason":"Runs mid-tier creator deals at a brand that fits your niche","sourceUrl":"https://example.com/glow-recipe-team"}}
{"seq":22,"t":24600,"type":"step.started","step":"circles","label":"Mapping who knows whom"}
{"seq":31,"t":41200,"type":"edge.found","edge":{"id":"e12","from":"m_a1","to":"m_j4","relation":"collaborated","evidenceUrl":"https://youtube.com/watch?v=example","evidenceQuote":"Kay and Jordan Park team up for a drugstore vs luxury dupe test","pageDate":"2025-08-14","confidence":0.8,"foundVia":["A:collab"]},"people":[{"id":"m_a1","name":"Kay Brooks","aliases":["@kaybeauty"],"urls":[]},{"id":"m_j4","name":"Jordan Park","aliases":[],"urls":[]}]}
{"seq":44,"t":58900,"type":"edge.found","edge":{"id":"e27","from":"m_j9","to":"m_m2","relation":"collaborated","evidenceUrl":"https://creatorweek.example/2025/panels","evidenceQuote":"Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park","pageDate":"2025-06-02","confidence":0.8,"foundVia":["D:maya-lee:panel"]},"people":[{"id":"m_j9","name":"Jordan Park","aliases":[],"urls":[]},{"id":"m_m2","name":"Maya Lee","aliases":[],"org":"Glow Recipe","urls":[]}]}
{"seq":50,"t":64500,"type":"step.completed","step":"circles","summary":"38 connections from 41 pages (6 rejected)","ms":39900}
{"seq":52,"t":65300,"type":"people.merged","into":"jordan-park@x","from":["m_j4","m_j9"]}
{"seq":54,"t":65900,"type":"step.completed","step":"paths","summary":"7 possible paths through 4 people","ms":1400}
{"seq":55,"t":65910,"type":"confirm.request","cards":[{"personId":"jordan-park@x","name":"Jordan Park","headline":"Beauty creator","evidence":[],"leadsTo":["Maya Lee (Glow Recipe)"]}]}
```

(The names and URLs above are placeholders for the shape of the data, not real results.)
