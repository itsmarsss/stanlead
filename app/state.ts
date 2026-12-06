// UI state machine (dev/docs/06-frontend.md § State, § Reducer). One reducer drives every
// screen from the event stream. Pure: side effects live in app/page.tsx.
import type { BoostEvent } from "@/lib/boosters";
import type { DebugInfo, RunEvent } from "@/lib/events";
import type {
  Edge, Fallback, Know, Messages, Near, Path, Person, Profile, PublicCard, RunSnapshot, RunStats,
  Seen, StepId, Target, TargetSpec,
} from "@/lib/types";

export type Screen = "input" | "orbit" | "results" | "error";

export type FeedLine = { seq: number; step: StepId; message: string; url?: string; domain?: string; kind: "info" | "edge" | "lead" | "warn" };

export type CardRef = { id: string; bridgeUrl: string; targetUrl: string; card?: PublicCard };

export type UIState = {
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
  seen: Record<string, Seen[]>;   // D60: dId -> unverified names, listed only (never drawn, scored or in a path)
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
  cards: Record<string, CardRef>;           // by pathId
  errors: { step?: StepId; message: string }[];
  fatal?: string;
  connectionLost?: boolean;                 // reconnect gave up after 3 tries (added in #10)
  debug: DebugInfo[];
};

export type MessageField = "toB" | "forwardable" | "toD" | "subjectLine";

export type Action =
  | { type: "submit"; profile: Profile; goal: string }
  | { type: "event"; event: RunEvent }
  | { type: "know"; know: Know }
  | { type: "unknow"; personId: string }
  | { type: "dismiss"; personId: string }
  | { type: "focusTarget"; dId: string }
  | { type: "findPaths" }
  | { type: "backToOrbit" }
  | { type: "selectPath"; id: string }
  | { type: "setStyle"; style: "mine" | "generic" }
  | { type: "editMessage"; pathId: string; style: "mine" | "generic"; field: MessageField; value: string }
  | { type: "messages"; pathId: string; messages: Messages }
  | { type: "cardCreated"; pathId: string; card: CardRef }
  | { type: "cardStatus"; pathId: string; card: PublicCard }
  | { type: "hydrate"; snapshot: RunSnapshot }
  | { type: "reset" }
  // Added in #10 for side effects the spec describes but the reducer table doesn't list.
  | { type: "setMock"; mock: boolean }
  | { type: "fail"; message: string }                // a request failed before any run event arrived
  | { type: "connectionLost"; lost: boolean }
  // Added in #20: back to Results without a new stream (mock mode replays one recorded phase 2).
  | { type: "showResults" }
  // Added in #29/#31/#30: people a booster route added, applied like their events (the phase-1
  // stream may be closed, so they arrive in the route's reply), plus the tap #29 makes.
  | { type: "boost"; events: BoostEvent[]; know?: Know };

export const FEED_CAP = 200;

export const initial: UIState = {
  screen: "input", mock: false, replay: false, lastSeq: -1,
  profile: { name: "", links: [] }, goal: "",
  targets: [], people: {}, edges: {}, near: {}, suggested: {}, seen: {}, knows: {}, dismissed: {},
  researchDone: false, feed: [], steps: {}, ranking: false, paths: [], messages: {},
  style: "mine", cards: {}, errors: [], debug: [],
};

export const push = (feed: FeedLine[], line: FeedLine) => [...feed, line].slice(-FEED_CAP);

export const msgKey = (pathId: string, style: "mine" | "generic") => style === "generic" ? `${pathId}#generic` : pathId;

export const domainOf = (url?: string) => {
  if (!url) return undefined;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return undefined; }
};

const omit = <T,>(o: Record<string, T>, k: string) => { const { [k]: _drop, ...rest } = o; return rest; };

function upsertBy<T>(list: T[], item: T, id: (x: T) => string): T[] {
  const i = list.findIndex(x => id(x) === id(item));
  return i < 0 ? [...list, item] : list.map((x, j) => j === i ? item : x);
}

// D49: a name the user gave with the goal is tapped on the server (applyKnow emits no event);
// the feed says "Tapped {name}: you said you know them", so the chip shows as known here.
export function markSaidKnown(s: UIState, message: string): UIState {
  const m = /^Tapped (.+?): you said you know them/.exec(message);
  if (!m) return s;
  const name = m[1].trim().toLowerCase();
  const p = Object.values(s.people).find(x => x.name.trim().toLowerCase() === name);
  if (!p || s.knows[p.id]) return s;
  return { ...s, knows: { ...s.knows, [p.id]: { personId: p.id, closeness: 2, at: Date.now() } } };
}

function toLine(e: Extract<RunEvent, { type: "step.progress" }>): FeedLine {
  return { seq: e.seq, step: e.step, message: e.message, url: e.url, domain: domainOf(e.url),
    kind: /^following lead/i.test(e.message) ? "lead" : "info" };
}

function warnLine(e: Extract<RunEvent, { type: "error" }>): FeedLine {
  return { seq: e.seq, step: e.step ?? "orbit", message: e.message, kind: "warn" };
}

// people, edges, near[dId] (an org entry upgrades to linked, never the reverse), and a feed line.
export function addNear(s: UIState, e: Extract<RunEvent, { type: "person.near" }>): UIState {
  const prev = s.people[e.person.id];
  const person = { ...prev, ...e.person, orgEvidence: e.person.orgEvidence ?? e.orgEvidence ?? prev?.orgEvidence };
  const list = s.near[e.dId] ?? [];
  const at = list.findIndex(n => n.personId === e.person.id);
  const near = at < 0 ? [...list, { personId: e.person.id, ring: e.ring }]
    : list[at].ring === "org" && e.ring === "linked" ? list.map((n, i) => i === at ? { ...n, ring: "linked" as const } : n)
    : list;
  const d = s.people[e.dId]?.name ?? "the target";
  const url = e.edge?.evidenceUrl ?? e.orgEvidence?.url ?? person.orgEvidence?.url;
  const message = e.edge
    ? `${person.name} and ${d}: ${e.edge.relation.replace(/_/g, " ")}`
    : `${person.name} works at ${person.org ?? "the same org"}`;
  return {
    ...s,
    people: { ...s.people, [person.id]: person },
    edges: e.edge ? { ...s.edges, [e.edge.id]: e.edge } : s.edges,
    near: { ...s.near, [e.dId]: near },
    feed: push(s.feed, { seq: e.seq, step: "orbit", message, url, domain: domainOf(url), kind: "edge" }),
  };
}

// D62: a suggestion may carry the person again (their LinkedIn photo): merged into people and their target card.
export function withPerson(s: UIState, p: Person | undefined): UIState {
  if (!p) return s;
  return {
    ...s, people: { ...s.people, [p.id]: { ...s.people[p.id], ...p } },
    targets: s.targets.some(t => t.person.id === p.id) ? s.targets.map(t => (t.person.id === p.id ? { ...t, person: { ...t.person, ...p } } : t)) : s.targets,
  };
}

export function addSuggestion(
  sug: UIState["suggested"], e: Extract<RunEvent, { type: "person.suggested" }>,
): UIState["suggested"] {
  const list = sug[e.personId] ?? [];
  return { ...sug, [e.personId]: upsertBy(list, { dId: e.dId, edgeId: e.edgeId }, x => x.dId) };
}

// Collapses merged people onto `into`: near (linked beats org), knows (latest tap wins),
// suggested, dismissed, edges (self edges dropped), targets and focusD.
export function applyMergeUI(s: UIState, e: Extract<RunEvent, { type: "people.merged" }>): UIState {
  const from = new Set(e.from.filter(id => id !== e.into));
  if (!from.size) return s;
  const map = (id: string) => from.has(id) ? e.into : id;

  const people = { ...s.people };
  for (const id of from) {
    if (!people[e.into] && people[id]) people[e.into] = { ...people[id], id: e.into };
    delete people[id];
  }

  const near: UIState["near"] = {};
  for (const [dId, list] of Object.entries(s.near)) {
    const key = map(dId);
    const out = [...(near[key] ?? [])];
    for (const n of list) {
      const pid = map(n.personId);
      if (pid === key) continue;
      const i = out.findIndex(x => x.personId === pid);
      if (i < 0) out.push({ personId: pid, ring: n.ring });
      else if (n.ring === "linked") out[i] = { personId: pid, ring: "linked" };
    }
    near[key] = out;
  }

  const knows: UIState["knows"] = {};
  for (const k of Object.values(s.knows)) {
    const pid = map(k.personId);
    if (!knows[pid] || knows[pid].at < k.at) knows[pid] = { ...k, personId: pid };
  }

  const suggested: UIState["suggested"] = {};
  for (const [pid, list] of Object.entries(s.suggested)) {
    const key = map(pid);
    let out = suggested[key] ?? [];
    for (const x of list) out = upsertBy(out, { ...x, dId: map(x.dId) }, y => y.dId);
    suggested[key] = out;
  }

  const dismissed: UIState["dismissed"] = {};
  for (const pid of Object.keys(s.dismissed)) dismissed[map(pid)] = true;

  const edges: UIState["edges"] = {};
  for (const [id, ed] of Object.entries(s.edges)) {
    const next = { ...ed, from: map(ed.from), to: map(ed.to) };
    if (next.from !== next.to) edges[id] = next;
  }

  const seen = new Set<string>();
  const targets = s.targets
    .map(t => from.has(t.person.id) ? { ...t, person: { ...t.person, id: e.into } } : t)
    .filter(t => !seen.has(t.person.id) && !!seen.add(t.person.id));

  return { ...s, people, near, knows, suggested, dismissed, edges, targets, focusD: s.focusD && map(s.focusD) };
}

function patchMessage(messages: UIState["messages"], a: Extract<Action, { type: "editMessage" }>): UIState["messages"] {
  const k = msgKey(a.pathId, a.style);
  const m = messages[k];
  return m ? { ...messages, [k]: { ...m, [a.field]: a.value } } : messages;
}

// A reload of /?run=<id>: the snapshot has the run's state; the page then re-reads the stored
// events (from seq 0) to rebuild the feed and step strip.
export function fromSnapshot(snap: RunSnapshot, mock = false): UIState {
  const screen: Screen = snap.status === "failed" ? "error"
    : snap.status === "completed" && snap.paths !== undefined ? "results" : "orbit";
  const steps: UIState["steps"] = {};
  for (const [id, ms] of Object.entries(snap.stepTimings)) steps[id as StepId] = { status: "done", ms };
  return {
    ...initial, mock, screen,
    runId: snap.id, replay: !!snap.sourceRunId, lastSeq: -1,
    profile: snap.profile, goal: snap.goal, spec: snap.spec,
    targets: snap.targets, focusD: snap.focusD ?? snap.targets[0]?.person.id,
    people: snap.people,
    edges: Object.fromEntries(snap.edges.map(e => [e.id, e])),
    near: snap.near, suggested: snap.suggested, seen: snap.seen ?? {}, knows: snap.knows,
    dismissed: Object.fromEntries(snap.dismissed.map(id => [id, true as const])),
    stats: snap.stats,
    researchDone: snap.status === "ready" || snap.status === "ranking" || snap.status === "completed",
    steps, ranking: snap.status === "ranking",
    paths: snap.paths ?? [], selectedPathId: snap.paths?.[0]?.id,
    messages: { ...snap.messages }, fallback: snap.fallback,
    fatal: snap.status === "failed" ? "The run failed" : undefined,
  };
}

// Booster replies carry events without a seq; they never move lastSeq.
export function applyBoost(s: UIState, events: BoostEvent[], know?: Know): UIState {
  let n = s;
  for (const e of events) {
    const ev = { ...e, seq: s.lastSeq, t: 0 } as RunEvent;
    if (ev.type === "person.near") n = addNear(n, ev);
    else if (ev.type === "person.suggested") n = withPerson({ ...n, suggested: addSuggestion(n.suggested, ev), edges: ev.edge ? { ...n.edges, [ev.edge.id]: ev.edge } : n.edges }, ev.person);
    else if (ev.type === "people.merged") n = applyMergeUI(n, ev);
  }
  return know ? { ...n, knows: { ...n.knows, [know.personId]: know } } : n;
}

export function reducer(s: UIState, a: Action): UIState {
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
        case "step.progress":    return markSaidKnown({ ...n, feed: push(n.feed, toLine(e)) }, e.message);
        case "step.completed":   return { ...n, steps: { ...n.steps, [e.step]: { status: e.partial ? "partial" : "done", ms: e.ms } } };
        case "target.found":     return { ...n, targets: upsertBy(n.targets, e.target, t => t.person.id),
                                          people: { ...n.people, [e.target.person.id]: e.target.person },
                                          focusD: n.focusD ?? e.target.person.id };
        case "person.near":      return addNear(n, e);
        case "edge.added":       return { ...n, edges: { ...n.edges, [e.edge.id]: e.edge } };
        case "person.suggested": return withPerson({ ...n, suggested: addSuggestion(n.suggested, e),
                                          edges: e.edge ? { ...n.edges, [e.edge.id]: e.edge } : n.edges }, e.person);
        case "person.seen":      return { ...n, seen: { ...n.seen, [e.dId]: [...(n.seen[e.dId] ?? []), e.seen] } };
        case "people.merged":    return applyMergeUI(n, e);
        case "stats":
        case "research.done":    return { ...n, stats: e.stats, researchDone: n.researchDone || e.type === "research.done" };
        case "path.ranked":      return { ...n, paths: e.paths, people: { ...n.people, ...e.people },
                                          selectedPathId: e.paths[0]?.id, fallback: undefined, screen: "results" };
        case "messages.ready":   return { ...n, messages: { ...n.messages, [msgKey(e.pathId, e.messages.style)]: { ...e.messages, flagged: e.flagged } } };
        case "fallback.ready":   return { ...n, fallback: e.fallback };
        case "run.completed":    return { ...n, ranking: false };
        case "debug":            return { ...n, debug: [...n.debug, e.detail].slice(-500) };
        case "error":            return e.recoverable
                                   ? { ...n, errors: [...n.errors, { step: e.step, message: e.message }], feed: push(n.feed, warnLine(e)) }
                                   : { ...n, fatal: e.message, ranking: false, screen: "error" };
        default:                 return n;
      }
    }
    case "know":           return { ...s, knows: { ...s.knows, [a.know.personId]: a.know } };
    case "unknow":         return { ...s, knows: omit(s.knows, a.personId) };
    case "dismiss":        return { ...s, dismissed: { ...s.dismissed, [a.personId]: true } };
    case "focusTarget":    return { ...s, focusD: a.dId };
    case "findPaths":      return { ...s, ranking: true };
    case "backToOrbit":    return { ...s, screen: "orbit" };
    case "selectPath":     return { ...s, selectedPathId: a.id };
    case "setStyle":       return { ...s, style: a.style };
    case "editMessage":    return { ...s, messages: patchMessage(s.messages, a) };
    case "messages":       return { ...s, messages: { ...s.messages, [msgKey(a.pathId, a.messages.style)]: a.messages } };
    case "cardCreated":    return { ...s, cards: { ...s.cards, [a.pathId]: a.card } };
    case "cardStatus":     return s.cards[a.pathId] ? { ...s, cards: { ...s.cards, [a.pathId]: { ...s.cards[a.pathId], card: a.card } } } : s;
    case "hydrate":        return fromSnapshot(a.snapshot, s.mock);
    case "reset":          return { ...initial, mock: s.mock };
    case "setMock":        return { ...s, mock: a.mock };
    case "fail":           return { ...s, fatal: a.message, ranking: false, screen: "error" };
    case "boost":          return applyBoost(s, a.events, a.know);
    case "showResults":    return s.paths.length || s.fallback ? { ...s, screen: "results", ranking: false } : s;
    case "connectionLost": return { ...s, connectionLost: a.lost, ranking: a.lost ? false : s.ranking };
  }
}

// After a reload, Results only knows the cards made in this tab: the selected path's existing card
// (if any) has to be looked up once, by GET /api/cards?runId&pathId, so the panel shows it and polls.
export function cardToLookUp(s: UIState, tried: ReadonlySet<string>): string | undefined {
  const id = s.selectedPathId;
  if (s.mock || s.screen !== "results" || !id || s.cards[id] || tried.has(id)) return undefined;
  return id;
}

// Who the user has tapped near each target (for tab dots and "You know: …").
export function knownNames(s: UIState): string[] {
  return Object.keys(s.knows).map(id => s.people[id]?.name ?? id);
}
