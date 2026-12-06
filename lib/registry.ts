// Run registry and event bus (dev/docs/03-architecture.md § Run registry).
// Event persistence is injected: no-op by default; lib/db.ts wires it to the run_events table.
import type { Ring, RunSnapshot } from "./types";
import type { DistributiveOmit, RunEvent } from "./events";

type Subscriber = (e: RunEvent) => void;
export type EventSink = (runId: string, phase: 1 | 2, ev: RunEvent) => void;
export type RunLoader = (id: string) => RunHandle | undefined;

let eventSink: EventSink = () => {};
let runLoader: RunLoader = () => undefined;

export function setEventSink(fn: EventSink) { eventSink = fn; }
export function setRunLoader(fn: RunLoader) { runLoader = fn; }

export class RunHandle {
  events: RunEvent[] = [];
  subs = new Set<Subscriber>();
  research = new AbortController();      // phase 1 only; aborted by Find my path
  phase1Done: Promise<void> = Promise.resolve();   // the runner sets this to phase1(h)
  startedAt = Date.now();
  phase: 1 | 2 = 1;
  constructor(public snap: RunSnapshot) {}

  get lastSeq() { return this.events.length - 1; }

  private nearSent = new Map<string, Ring>();      // `${dId}|${personId}` -> ring last sent

  emit(input: DistributiveOmit<RunEvent, "seq" | "t">) {
    const e = this.gateNear(input);
    if (!e) return undefined;
    const ev = { ...e, seq: this.events.length, t: Date.now() - this.startedAt } as RunEvent;
    this.events.push(ev);
    // A failed event write or a throwing subscriber is logged, never thrown into the step that
    // emitted: one bad listener (or a full disk) mustn't end the run for everyone else.
    try { eventSink(this.snap.id, this.phase, ev); } catch (err) { logEmitError("persist", err); }
    for (const s of this.subs) {
      try { s(ev); } catch (err) { logEmitError("subscriber", err); }
    }
    return ev;
  }

  // person.near goes out once per (person, target), and once more when an org-ring person turns
  // linked (the chip moves inward). A further edge for someone already shown becomes the lighter
  // edge.added; a repeat with nothing new is dropped (05 § Per extracted person, live run Dec 5).
  private gateNear(e: DistributiveOmit<RunEvent, "seq" | "t">): DistributiveOmit<RunEvent, "seq" | "t"> | undefined {
    if (e.type === "people.merged") { this.remapNear(e.into, e.from); return e; }
    if (e.type !== "person.near") return e;
    const key = `${e.dId}|${e.person.id}`;
    const prev = this.nearSent.get(key);
    if (!prev || (prev === "org" && e.ring === "linked")) { this.nearSent.set(key, e.ring); return e; }
    return e.edge ? { type: "edge.added", dId: e.dId, personId: e.person.id, edge: e.edge, ...(e.via ? { via: e.via, depth: e.depth } : {}) } : undefined;
  }

  private remapNear(into: string, from: string[]) {
    const drop = new Set(from.filter(id => id !== into));
    const re = (id: string) => (drop.has(id) ? into : id);
    const next = new Map<string, Ring>();
    for (const [key, ring] of this.nearSent) {
      const [d, p] = key.split("|").map(re);
      const k = `${d}|${p}`;
      if (d !== p) next.set(k, next.get(k) === "linked" ? "linked" : ring);
    }
    this.nearSent = next;
  }

  subscribe(after: number, fn: Subscriber) {
    for (const ev of this.events) if (ev.seq > after) fn(ev);   // catch up first
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }
}

function logEmitError(where: string, err: unknown) {
  console.error(`[registry] ${where} failed:`, err instanceof Error ? err.message : String(err));
}

const g = globalThis as { __bridgeRuns?: Map<string, RunHandle> };
export const registry: Map<string, RunHandle> = (g.__bridgeRuns ??= new Map());

// Registry first; otherwise the injected loader rebuilds the handle (from SQLite once #3/#6 land).
export function getRun(id: string): RunHandle | undefined {
  const live = registry.get(id);
  if (live) return live;
  const loaded = runLoader(id);
  if (loaded) registry.set(id, loaded);
  return loaded;
}
