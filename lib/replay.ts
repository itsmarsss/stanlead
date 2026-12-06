// Replay (dev/docs/07-cache-ops-testing.md § Replay, D25, #23). A replay is a new run whose
// source_run_id points at a completed run with the same run key. Phase 1 re-emits the source's
// stored events with compressed timing (debug dropped), then copies its research state. Taps
// are live. Phase 2 replays only when the taps equal the source's ({personId, closeness} sets);
// otherwise the runner runs it live, which is cache-warm. The source run is never changed.
import * as store from "./db";
import { getEnv } from "./env";
import type { DistributiveOmit, RunEvent } from "./events";
import { sleep } from "./http";
import type { RunHandle } from "./registry";
import { isMemoryEdgeId } from "./memory";
import type { Know, Person, RunSnapshot } from "./types";

export const MAX_GAP_MS = 1_500;

type Emittable = DistributiveOmit<RunEvent, "seq" | "t">;

const strip = (e: RunEvent): Emittable => {
  const { seq: _seq, t: _t, ...rest } = e;
  return rest as Emittable;
};

/** The completed live run to replay for this key, a pinned one first (07 § Replay). */
export const findSource = (runKey: string): string | undefined => store.findLatestCompleted(runKey)?.id;

// Network memory suggestions (D40) belong to whoever ran the run: the source's are dropped and
// this run's own (recalled for its owner while the events replayed) are kept.
function mergeSuggested(src: RunSnapshot["suggested"], dst: RunSnapshot["suggested"]): RunSnapshot["suggested"] {
  const out: RunSnapshot["suggested"] = {};
  for (const [pid, list] of Object.entries(src)) {
    const keep = list.filter(s => !isMemoryEdgeId(s.edgeId));
    if (keep.length) out[pid] = keep;
  }
  for (const [pid, list] of Object.entries(dst)) {
    for (const s of list) {
      if (!isMemoryEdgeId(s.edgeId)) continue;
      const to = (out[pid] ??= []);
      if (!to.some(x => x.dId === s.dId)) to.push(s);
    }
  }
  return out;
}

const isMemoryEvent = (e: RunEvent) => e.type === "person.suggested" && isMemoryEdgeId(e.edgeId);

// Everything phase 1 leaves in the snapshot. Taps, notes, paths and messages are the user's own;
// ownerKey (D40), connections and partial belong to this run. lib/replay.test.ts lists every field.
export function copyResearch(dst: RunSnapshot, src: RunSnapshot) {
  const c = structuredClone(src);
  Object.assign(dst, {
    normalized: c.normalized, spec: c.spec, targets: c.targets,
    people: { ...dst.people, ...c.people },
    edges: c.edges, near: c.near, aLinked: c.aLinked, suggested: mergeSuggested(c.suggested, dst.suggested),
    hooks: c.hooks, places: c.places, stats: c.stats, rejected: c.rejected, retriedTargets: c.retriedTargets,
    searchSources: c.searchSources, deeper: c.deeper, seen: c.seen,
    stepTimings: { profile: c.stepTimings.profile, spec: c.stepTimings.spec, targets: c.stepTimings.targets, orbit: c.stepTimings.orbit },
  });
}

// Every person the source's phase-1 events named (ids as the chips show them) plus its final
// people, so a tap during the replay is accepted before the research state is copied.
function seedPeople(dst: RunSnapshot, src: RunSnapshot, evs: RunEvent[]) {
  const add = (p: Person) => { if (!dst.people[p.id]) dst.people[p.id] = structuredClone(p); };
  for (const e of evs) {
    if (e.type === "target.found") add(e.target.person);
    if (e.type === "person.near") add(e.person);
  }
  for (const p of Object.values(src.people)) if (p.id !== "a") add(p);
}

const gap = (dt: number) => Math.max(0, Math.min(dt * getEnv().REPLAY_SPEED, MAX_GAP_MS));

/** Phase 1 of a replay run. Find my path (h.research aborted) stops re-emitting at once. */
export async function replayPhase1(h: RunHandle, sourceId: string): Promise<void> {
  h.phase = 1;
  h.snap.status = "researching";
  h.emit({ type: "run.started", runId: h.snap.id, replay: true, phase: 1 });
  const src = store.loadSnapshot(sourceId);
  const all = store.events(sourceId, 1);
  if (!src) {
    h.snap.status = "failed";
    h.emit({ type: "error", message: "The cached run is gone", recoverable: false });
    store.saveSnapshot(h.snap);
    return;
  }
  seedPeople(h.snap, src, all);
  store.saveSnapshot(h.snap);
  const signal = h.research.signal;
  let prevT = all.find(e => e.type === "run.started")?.t ?? 0;
  for (const e of all) {
    if (e.type === "debug" || e.type === "run.started" || e.type === "research.done" || isMemoryEvent(e)) continue;
    if (signal.aborted) break;
    await sleep(gap(e.t - prevT), signal);
    if (signal.aborted) break;
    prevT = e.t;
    h.emit(strip(e));
  }
  copyResearch(h.snap, src);
  h.snap.status = "ready";
  h.emit({ type: "research.done", stats: { ...h.snap.stats } });
  store.saveSnapshot(h.snap);
}

const tapSet = (knows: Record<string, Know>) =>
  Object.values(knows).map(k => `${k.personId}|${k.closeness}`).sort().join("\n");

/** Same set of {personId, closeness}; voice-note wording doesn't matter (07 § Replay). */
export const tapsMatch = (a: Record<string, Know>, b: Record<string, Know>) => tapSet(a) === tapSet(b);

/** The source's last phase 2: the events after its last phase-2 run.started, or [] if it has none. */
export function lastPhase2(sourceId: string): RunEvent[] {
  const evs = store.events(sourceId, 2);
  const start = evs.findLastIndex(e => e.type === "run.started");
  return start < 0 ? [] : evs.slice(start);
}

/** The source snapshot when this replay run's phase 2 can be replayed, else undefined (run it live). */
export function phase2Source(h: RunHandle): RunSnapshot | undefined {
  const id = h.snap.sourceRunId;
  if (!id) return undefined;
  const src = store.loadSnapshot(id);
  if (!src || !src.paths || !tapsMatch(h.snap.knows, src.knows)) return undefined;
  // A go-deeper pass on this run (D50) added research the source's phase 2 never saw.
  if (h.snap.deeper && h.snap.deeper.at !== src.deeper?.at) return undefined;
  return lastPhase2(id).some(e => e.type === "run.completed") ? src : undefined;
}

/** Re-emits the source's last phase 2 and copies its paths, messages and plan. */
export async function replayPhase2(h: RunHandle, src: RunSnapshot): Promise<void> {
  h.emit({ type: "run.started", runId: h.snap.id, replay: true, phase: 2 });
  const evs = lastPhase2(src.id);
  let prevT = evs[0]?.t ?? 0;
  for (const e of evs) {
    if (e.type === "debug" || e.type === "run.started" || e.type === "run.completed") continue;
    await sleep(gap(e.t - prevT));
    prevT = e.t;
    h.emit(strip(e));
  }
  const c = structuredClone(src);
  h.snap.paths = c.paths;
  h.snap.messages = { ...h.snap.messages, ...c.messages };
  h.snap.fallback = c.fallback;
  for (const [id, n] of Object.entries(c.parsedNotes)) h.snap.parsedNotes[id] ??= n;
  h.snap.status = "completed";
  h.emit({ type: "run.completed" });
}
