// Run registry and event bus (dev/docs/03-architecture.md § Run registry).
// Event persistence is injected: no-op by default; lib/db.ts wires it to the run_events table.
import type { RunSnapshot } from "./types";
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

  emit(e: DistributiveOmit<RunEvent, "seq" | "t">) {
    const ev = { ...e, seq: this.events.length, t: Date.now() - this.startedAt } as RunEvent;
    this.events.push(ev);
    eventSink(this.snap.id, this.phase, ev);
    for (const s of this.subs) s(ev);
    return ev;
  }

  subscribe(after: number, fn: Subscriber) {
    for (const ev of this.events) if (ev.seq > after) fn(ev);   // catch up first
    this.subs.add(fn);
    return () => { this.subs.delete(fn); };
  }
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
