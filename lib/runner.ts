// The runner (dev/docs/05-pipeline.md § Runner; 03 § Run state machine, § Run registry):
// creates runs, drives phase 1 (research) and phase 2 (paths), applies taps, and rebuilds
// runs from SQLite after a restart.
import { createHash, randomBytes } from "node:crypto";
import * as store from "./db";
import { exactCounts } from "./graph";
import { normName } from "./people";
import { A_PLACEHOLDER, isPlaceholderName } from "./handles";
import { watchGraph } from "./li-graph";
import { isFatal } from "./llm";
import { rememberTap, watchMemory } from "./memory";
import { onVoiceNote } from "./notes";
import { RunHandle, registry, setRunLoader } from "./registry";
import { findSource, phase2Source, replayPhase1, replayPhase2 } from "./replay";
import type { KnowBody, RunRequest } from "./schemas";
import { canonicalUrl } from "./search";
import { PHASE1, PHASE2 } from "./steps";
import { givenFor, unmatchedKnows } from "./steps/4-orbit";
import { rank, rankPaths } from "./steps/6-rank";
import { messages } from "./steps/7-messages";
import { DEEPER_MS, deeperResearch, planDeeper } from "./steps/deeper";
import type { Step, StepCtx } from "./steps/types";
import type { KnownName, Profile, ProfileInput, RunSnapshot, RunStats, StepId } from "./types";
import { anySignal, extendableTimeout, timeoutSignal } from "./http";

// ---- Keys and creation ----

// sha256 of the lowercased name, the sorted canonical links and the normalised goal (07 § Keys).
// The about line isn't part of the key; no name keys like the "You" placeholder (D48). Names the
// user said they know (D49) add searches, so they join the key; none keeps the old key.
export const runKey = (p: ProfileInput, goal: string, knows: KnownName[] = []) =>
  createHash("sha256").update(JSON.stringify([
    (p.name?.trim() || A_PLACEHOLDER).toLowerCase(),
    [...p.links].map(canonicalUrl).sort(),
    goal.trim().replace(/\s+/g, " ").toLowerCase(),
    ...(knows.length ? [[...new Set(knows.map(k => normName(k.name)))].sort()] : []),
  ])).digest("hex");

// No name (D48): A is "You" until step 1 reads the name from A's pages.
const withName = (p: ProfileInput): Profile => ({ ...p, name: p.name?.trim() || A_PLACEHOLDER });

export function newSnapshot(id: string, input: ProfileInput, goal: string, knows: KnownName[] = []): RunSnapshot {
  const profile = withName(input);
  return {
    id, runKey: runKey(profile, goal, knows), status: "created", createdAt: Date.now(),
    profile, goal,
    targets: [],
    // A's person id is always "a" (05 § People index).
    people: { a: { id: "a", name: profile.name, aliases: [], handles: [], urls: [...profile.links] } },
    edges: [], near: {}, aLinked: {}, suggested: {}, knows: {}, dismissed: [],
    parsedNotes: {}, hooks: {}, messages: {},
    stats: { pagesRead: 0, edgesVerified: 0, edgesRejected: 0, people: 0, ms: 0 },
    stepTimings: {}, rejected: [],
    ...(knows.length ? { knowsGiven: structuredClone(knows) } : {}),
  };
}

// Creates a run and starts phase 1 without awaiting it. Callers subscribe afterwards; the
// handle's catch-up replays anything emitted before they did.
export function createRun(profile: ProfileInput, goal: string, steps: Step[] = PHASE1, ownerKey?: string, knows: KnownName[] = []): RunHandle {
  sweepRegistry();
  const h = new RunHandle(newSnapshot(`r_${randomBytes(6).toString("hex")}`, profile, goal, knows));
  h.startedAt = h.snap.createdAt;
  registry.set(h.snap.id, h);
  withMemory(h, ownerKey);
  watchGivenKnows(h);
  store.saveSnapshot(h.snap);
  h.phase1Done = phase1(h, steps);
  return h;
}

// A replay of a completed run with the same key (07 § Replay): a new run id whose phase 1
// re-emits the source's events. The source is never changed.
export function createReplay(profile: ProfileInput, goal: string, sourceId: string, ownerKey?: string, knows: KnownName[] = []): RunHandle {
  sweepRegistry();
  const snap: RunSnapshot = { ...newSnapshot(`r_${randomBytes(6).toString("hex")}`, profile, goal, knows), sourceRunId: sourceId };
  const h = new RunHandle(snap);
  h.startedAt = snap.createdAt;
  registry.set(snap.id, h);
  withMemory(h, ownerKey);
  watchGivenKnows(h);
  store.saveSnapshot(snap);
  h.phase1Done = replayPhase1(h, sourceId).then(() => {
    adoptReplayedName(snap);
    if (snap.knowsGiven?.length) snap.knowsUnmatched = unmatchedKnows(snap);
    tapDeclared(h);
  });
  return h;
}

// `auto` (the default) replays the newest completed run for this (profile, goal), a pinned one
// first, else runs live. `live` always runs live. `replay` returns null (404) if nothing is cached.
// `ownerKey` names whose network memory the run uses (Text StanLead: the sender's handle);
// by default it comes from the profile (D40).
export async function startOrReplay(body: RunRequest, ownerKey?: string): Promise<RunHandle | null> {
  if (body.mode !== "live") {
    const source = findSource(runKey(body.profile, body.goal, body.knows));
    if (source) return createReplay(body.profile, body.goal, source, ownerKey, body.knows);
  }
  if (body.mode === "replay") return null;
  return createRun(body.profile, body.goal, PHASE1, ownerKey, body.knows);
}

// A replay copies A's person from the source, with the name step 1 read there (D48).
function adoptReplayedName(snap: RunSnapshot) {
  const a = snap.people.a?.name;
  if (a && isPlaceholderName(snap.profile.name) && !isPlaceholderName(a)) snap.profile.name = a;
}

// ---- Network memory hook (D40; lib/memory.ts) ----

// Sets the run's owner and glows remembered people as they arrive. Before phase 1 starts. The
// owner is the signed-in person's (or the texter's) and nobody else's (D67): a run started signed
// out has none, so it reads and writes no one's network, whatever link its profile names.
function withMemory(h: RunHandle, ownerKey?: string) {
  if (ownerKey) h.snap.ownerKey = ownerKey;
  watchMemory(h);
  watchGraph(h);   // D56: her LinkedIn graph turns a 1st/2nd-degree target into a path as it's found
}

// ---- Names the user said they know (D49) ----

// Someone the user named with the goal is tapped the moment a target or orbit event names them,
// whichever search found them: the user declared they know them (rule 2), and the link to the
// target passed acceptEdge (or the org check) like any other. On a microtask, like memory, so
// the tap follows the person.near on every subscriber.
function watchGivenKnows(h: RunHandle) {
  const given = h.snap.knowsGiven;
  if (!given?.length) return;
  const un = h.subscribe(h.lastSeq, e => {
    if (e.type === "research.done" || (e.type === "error" && !e.recoverable)) { un(); return; }
    const p = e.type === "person.near" ? e.person : e.type === "target.found" ? e.target.person : undefined;
    const k = p && p.id !== "a" ? givenFor(given, p) : undefined;
    if (!p || !k) return;
    queueMicrotask(() => {
      if (h.snap.knows[p.id] || !h.snap.people[p.id]) return;
      const r = applyKnow(h, { personId: p.id, closeness: k.closeness ?? 2, ...(k.note ? { voiceNote: k.note } : {}) });
      if (r.ok) h.emit({ type: "step.progress", step: "orbit", message: `Tapped ${p.name}: you said you know them` });
    });
  });
}

// A given name with no public link to a target was tapped in the source run as A's own
// declaration (step 4), with no event to replay; the replay taps the same person again.
function tapDeclared(h: RunHandle) {
  for (const name of h.snap.knowsUnmatched ?? []) {
    const k = h.snap.knowsGiven?.find(g => givenFor([g], { name, aliases: [] }));
    const p = k && Object.values(h.snap.people).find(x => x.id !== "a" && givenFor([k], x));
    if (k && p && !h.snap.knows[p.id]) applyKnow(h, { personId: p.id, closeness: k.closeness ?? 2, ...(k.note ? { voiceNote: k.note } : {}) });
  }
}

// ---- Phases ----

// Runs whose phase 2 has been requested (it may still be waiting for research to stop).
const ranking = new WeakSet<RunHandle>();

export async function phase1(h: RunHandle, steps: Step[] = PHASE1): Promise<void> {
  h.phase = 1;
  h.snap.status = "researching";
  h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 1 });
  try {
    for (const step of steps) {
      if (h.research.signal.aborted) break;           // the user pressed Find my path early
      await runStep(h, step, h.research.signal);
      save(h);
    }
  } catch (err) {
    failRun(h, err);
    return;
  }
  h.snap.stats.ms = Date.now() - h.startedAt;
  Object.assign(h.snap.stats, exactCounts(h.snap));
  h.snap.status = "ready";
  h.emit({ type: "research.done", stats: { ...h.snap.stats } });
  save(h);
}

export async function phase2(h: RunHandle, opts: { focusD?: string } = {}, steps: Step[] = PHASE2): Promise<void> {
  ranking.add(h);
  try {
    if (h.snap.status === "researching" || h.snap.status === "created") { h.research.abort(); await h.phase1Done; }
    // Find my path during a go-deeper pass stops it (what it found is kept) and ranks with that.
    const deep = deepening.get(h);
    if (deep) { deep.stop.abort(); await deep.done; }
    if (h.snap.status === "failed") return;
    h.phase = 2;
    h.snap.status = "ranking";
    h.snap.focusD = opts.focusD ?? h.snap.focusD;
    // A replay run with the source's taps replays phase 2 too; other taps run it live (cache-warm).
    const source = phase2Source(h);
    if (source) return await replayPhase2(h, source);
    h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 2 });
    delete h.snap.partial;
    const never = new AbortController().signal;       // phase 2 isn't cancellable from the UI
    for (const step of steps) {
      await runStep(h, step, never);
      save(h);
      if (h.snap.partial) break;                      // the model is gone: later steps would fail the same way
    }
    h.snap.status = "completed";
    h.emit({ type: "run.completed" });
  } catch (err) {
    failRun(h, err);
  } finally {
    ranking.delete(h);
    save(h);
  }
}

// A failed write (disk full, locked file) must not stop a run: the events still stream and
// the next save catches up.
function save(h: RunHandle) {
  try { store.saveSnapshot(h.snap); } catch (err) { console.error(`[runner] saving ${h.snap.id} failed:`, errorMessage(err)); }
}

// Anything that escapes a phase ends it with a terminal event, so a client never waits on a
// stream that has nothing left to send. runStep has already reported a fatal step error.
function failRun(h: RunHandle, err: unknown) {
  if (h.snap.status !== "failed") {
    h.snap.status = "failed";
    h.emit({ type: "error", message: errorMessage(err), recoverable: false });
  }
  save(h);
}

// Phase 2 may start in researching (it stops research), ready or completed, once at a time.
export function canStartPhase2(h: RunHandle): boolean {
  return !ranking.has(h) && (h.snap.status === "researching" || h.snap.status === "ready" || h.snap.status === "completed");
}

// A phase is running (or about to): re-attaching clients should stream live, not a list.
export function isActive(h: RunHandle): boolean {
  return ranking.has(h) || h.snap.status === "created" || h.snap.status === "researching" || h.snap.status === "ranking";
}

export function endEventFor(h: RunHandle): "research.done" | "run.completed" {
  return ranking.has(h) || h.phase === 2 ? "run.completed" : "research.done";
}

// After its deadline, a step gets this long to unwind before the runner moves on without it.
// The orbit drains in-flight work for 3 s, so this sits above that.
export const STEP_GRACE_MS = 5_000;

// Resolves STEP_GRACE_MS after `signal` aborts; never while the step is inside its budget.
function overdue(signal: AbortSignal): Promise<"overdue"> {
  return new Promise(resolve => {
    const later = () => { const id = setTimeout(() => resolve("overdue"), STEP_GRACE_MS); id.unref?.(); };
    if (signal.aborted) later();
    else signal.addEventListener("abort", later, { once: true });
  });
}

async function runStep(h: RunHandle, step: Step, phaseSignal: AbortSignal) {
  const t0 = Date.now();
  const budget = extendableTimeout(step.timeoutMs);
  const signal = anySignal(phaseSignal, budget.signal);
  h.emit({ type: "step.started", step: step.id, label: step.label });
  const { ctx, flush } = makeCtx(h, step, signal, budget.extend);
  let partial = false;
  try {
    // A step that ignores its signal can't hold the run: past the grace it's left behind
    // (its late rejection is swallowed) and the run continues with what's in the snapshot.
    const work = step.run(ctx);
    if (await Promise.race([work, overdue(signal)]) === "overdue") {
      work.catch(() => {});
      partial = true;
      ctx.progress("Took too long, moving on with what we found");
    }
  } catch (err) {
    if (signal.aborted) partial = true;                       // timeout or research stopped: keep what we have
    else if (isFatal(err) && keepsResults(h)) { keepResults(h, step, err); partial = true; }
    else if (isFatal(err)) {
      flush();
      h.snap.status = "failed";
      h.emit({ type: "error", step: step.id, message: errorMessage(err), recoverable: false });
      throw err;
    } else h.emit({ type: "error", step: step.id, message: errorMessage(err), recoverable: true });
  }
  if (signal.aborted) partial = true;
  flush();
  const ms = Date.now() - t0;
  h.snap.stepTimings[step.id] = ms;
  h.emit({ type: "step.completed", step: step.id, summary: summarize(step.id, h.snap), ms, ...(partial ? { partial } : {}) });
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

// A fatal model error in phase 2 after ranking (#79) doesn't fail the run: the paths (or the
// fallback plan) are already on screen. The client turns a non-recoverable error into the error
// screen (app/state.ts), so this one is recoverable; the snapshot's `partial` says why.
function keepsResults(h: RunHandle): boolean {
  if (h.phase !== 2 || !(h.snap.paths?.length || h.snap.fallback)) return false;
  // Only results ranked in this phase 2: a re-rank that fails early mustn't keep stale paths.
  for (let i = h.events.length - 1; i >= 0; i--) {
    const e = h.events[i];
    if (e.type === "path.ranked" || e.type === "fallback.ready") return true;
    if (e.type === "run.started") return false;
  }
  return false;
}

function keepResults(h: RunHandle, step: Step, err: unknown) {
  const message = `Messages unavailable: model access failed (${errorMessage(err)}). Your paths are kept.`;
  h.snap.partial = { step: step.id, message };
  h.emit({ type: "step.progress", step: step.id, message });
  h.emit({ type: "error", step: step.id, message, recoverable: true });
}

// ---- Step context ----

const STATS_EVERY_MS = 500;
type Throttle = { last: number; timer?: ReturnType<typeof setTimeout> };
const throttles = new WeakMap<RunHandle, Throttle>();

// bumpStats adds to snap.stats at once but emits `stats` at most every 500 ms per run
// (a trailing emit carries the latest numbers). flush() sends any pending update now.
export function makeCtx(h: RunHandle, step: Step, signal: AbortSignal, extend?: (ms: number) => void): { ctx: StepCtx; flush: () => void } {
  let th = throttles.get(h);
  if (!th) { th = { last: 0 }; throttles.set(h, th); }
  const state = th;
  const send = () => {
    state.timer = undefined;
    state.last = Date.now();
    h.snap.stats.ms = state.last - h.startedAt;
    h.emit({ type: "stats", stats: { ...h.snap.stats } });
  };
  const ctx: StepCtx = {
    run: h,
    snap: h.snap,
    signal,
    ...(extend ? { extend } : {}),
    progress: (message, url) => {
      h.emit(url ? { type: "step.progress", step: step.id, message, url } : { type: "step.progress", step: step.id, message });
    },
    bumpStats: (d: Partial<RunStats>) => {
      const s = h.snap.stats;
      for (const k of Object.keys(d) as (keyof RunStats)[]) s[k] += d[k] ?? 0;
      // The bumps only say "something changed": the counts themselves come from the snapshot,
      // so a duplicate edge or a merge never inflates the honesty counter.
      Object.assign(s, exactCounts(h.snap));
      if (state.timer) return;
      const wait = state.last + STATS_EVERY_MS - Date.now();
      if (wait <= 0) send();
      else state.timer = setTimeout(send, wait);
    },
  };
  const flush = () => { if (state.timer) { clearTimeout(state.timer); send(); } };
  return { ctx, flush };
}

// One line for step.completed, from whatever the step left in the snapshot.
export function summarize(id: StepId, s: RunSnapshot): string {
  const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;
  switch (id) {
    case "profile": return s.normalized?.aboutA ? s.normalized.aboutA.slice(0, 80) : "Using your name and goal";
    case "spec": return s.spec ? `${n(s.spec.roles.length, "role")}, ${n(s.spec.exampleOrgs.length, "org")}, ${n(s.spec.queries.length, "search", "searches")}` : "No target spec yet";
    case "targets": return n(s.targets.length, "target");
    case "orbit": {
      const people = new Set(Object.values(s.near).flat().map(x => x.personId)).size;
      return `${n(people, "person", "people")} around ${n(s.targets.length, "target")} (${s.stats.edgesRejected} rejected)`;
    }
    case "notes": return n(Object.keys(s.parsedNotes).length, "note") + " parsed";
    case "rank": return n(s.paths?.length ?? 0, "path");
    case "messages": return n(Object.keys(s.messages).length, "message set");
    case "fallback": return s.fallback ? n(s.fallback.steps.length, "step") : "Not needed";
  }
}

// ---- Go deeper (D50) ----

// Runs with a go-deeper pass in progress: its stop switch, and the promise phase 2 waits on.
const deepening = new WeakMap<RunHandle, { stop: AbortController; done: Promise<void> }>();

/** A pass may start once research is over (ready or completed), one at a time, never while ranking. */
export function canStartDeeper(h: RunHandle): boolean {
  return !ranking.has(h) && !deepening.has(h) && (h.snap.status === "ready" || h.snap.status === "completed") && h.snap.targets.length > 0;
}

export const isDeepening = (h: RunHandle) => deepening.has(h);

// The pass's research has no Step of its own (the UI's step list is fixed): its feed lines are orbit lines.
const DEEPER_STEP: Step = { id: "orbit", label: "Looking one step further", timeoutMs: DEEPER_MS, run: async () => {} };

const pathIds = (paths: { id: string }[]) => paths.map(p => p.id).join("\n");

/**
 * The go-deeper pass (05 § Step 4 → Go deeper, D50): deeper.started, the bounded research
 * (DEEPER_MS, abortable, partial results kept), then, on a run that was already ranked, step 6 and
 * step 7 again when the top paths changed, and deeper.done last. On a ready run phase 2 ranks later.
 */
export function deeper(h: RunHandle, opts: { dId?: string } = {}, after: Step[] = [rank, messages]): Promise<void> {
  const stop = new AbortController();
  const done = runDeeper(h, opts, after, stop.signal);
  deepening.set(h, { stop, done });
  return done;
}

async function runDeeper(h: RunHandle, opts: { dId?: string }, after: Step[], stopSignal: AbortSignal): Promise<void> {
  const t0 = Date.now();
  const ranked = h.snap.status === "completed" ? [...(h.snap.paths ?? [])] : undefined;
  try {
    const plan = planDeeper(h.snap, opts.dId);
    h.emit({ type: "deeper.started", dIds: plan.dIds, around: [...new Set(plan.beam.map(b => b.cId))], queries: plan.pairs.length + plan.beam.reduce((n, b) => n + b.queries.length, 0) });
    const signal = anySignal(stopSignal, timeoutSignal(DEEPER_MS));
    const { ctx, flush } = makeCtx(h, DEEPER_STEP, signal);
    ctx.progress(plan.beam.length || plan.pairs.length ? "Looking one step further out" : "Nobody to look further from yet");
    let out = { added: [] as string[], queries: 0, partial: false };
    try {
      out = await deeperResearch(ctx, plan);
    } catch (err) {
      if (!signal.aborted) h.emit({ type: "error", step: "orbit", message: `The deeper search stopped: ${errorMessage(err)}`, recoverable: true });
      out.partial = true;
    }
    flush();
    Object.assign(h.snap.stats, exactCounts(h.snap));
    h.snap.deeper = { at: Date.now(), added: out.added, queries: out.queries, ms: Date.now() - t0, ...(out.partial ? { partial: true as const } : {}) };
    save(h);
    const next = rankPaths(h.snap);
    if (ranked && !stopSignal.aborted && pathIds(next) !== pathIds(ranked)) await rerank(h, after);
    h.emit({ type: "deeper.done", added: out.added.length, paths: ranked ? h.snap.paths?.length ?? 0 : next.length, ms: Date.now() - t0, ...(out.partial ? { partial: true } : {}) });
  } catch (err) {
    h.emit({ type: "error", step: "orbit", message: `The deeper search failed: ${errorMessage(err)}`, recoverable: true });
    h.emit({ type: "deeper.done", added: 0, paths: h.snap.paths?.length ?? 0, ms: Date.now() - t0, partial: true });
  } finally {
    deepening.delete(h);
    save(h);
  }
}

// Steps 6 and 7 again on a ranked run, without a new phase: the paths change in place and the run stays completed.
async function rerank(h: RunHandle, steps: Step[]) {
  ranking.add(h);
  h.snap.status = "ranking";
  try {
    const never = new AbortController().signal;
    for (const step of steps) {
      await runStep(h, step, never);
      save(h);
      if (h.snap.partial) break;
    }
  } finally {
    ranking.delete(h);
    if (h.snap.status === "ranking") h.snap.status = "completed";
  }
}

/**
 * A booster changed who A knows after the run was ranked (D54: LinkedIn mutuals): steps 6 and 7
 * again, in place, when the top paths changed. Nothing while ranking, deepening or before phase 2.
 */
export async function rerankIfRanked(h: RunHandle, steps: Step[] = [rank, messages]): Promise<void> {
  if (h.snap.status !== "completed" || ranking.has(h) || deepening.has(h)) return;
  if (pathIds(rankPaths(h.snap)) === pathIds(h.snap.paths ?? [])) return;
  try { await rerank(h, steps); } catch (err) {
    h.emit({ type: "error", step: "rank", message: `Re-ranking failed: ${errorMessage(err)}`, recoverable: true });
  } finally { save(h); }
}

// ---- Taps ----

export type KnowResult = { ok: true } | { ok: false; status: 404 | 409; error: string };

// Taps (and boosters, which add people to tap) are open while researching, ready or completed.
export function tapsOpen(h: RunHandle): boolean {
  const s = h.snap.status;
  return !ranking.has(h) && (s === "researching" || s === "ready" || s === "completed");
}

export const tapsClosedReason = (h: RunHandle) => `Taps are closed while the run is ${ranking.has(h) ? "ranking" : h.snap.status}`;

// Tap, untap or dismiss (05 § Know taps and voice notes). Saved to the snapshot every time.
// `remember: false` (D67): the tap came from someone who isn't the run's signed-in owner, so it
// changes this run only, never her network memory.
export function applyKnow(h: RunHandle, body: KnowBody, opts: { remember?: boolean } = {}): KnowResult {
  const pid = body.personId;
  if (!h.snap.people[pid]) return { ok: false, status: 404, error: `Unknown personId: ${pid}` };
  if (!tapsOpen(h)) return { ok: false, status: 409, error: tapsClosedReason(h) };
  if ("remove" in body) delete h.snap.knows[pid];
  else if ("dismiss" in body) { if (!h.snap.dismissed.includes(pid)) h.snap.dismissed.push(pid); }
  else h.snap.knows[pid] = { personId: pid, closeness: body.closeness, ...(body.level ? { level: body.level } : {}), ...(body.voiceNote ? { voiceNote: body.voiceNote } : {}), at: Date.now() };
  store.saveSnapshot(h.snap);
  if (opts.remember !== false) rememberTap(h, pid, "closeness" in body);   // D40: memory hook
  if ("closeness" in body && body.voiceNote) onVoiceNote(h, pid);
  return { ok: true };
}

// ---- Registry: rebuild and eviction ----

const IDLE_MS = 60 * 60 * 1000;

// After a restart (or eviction) a run is rebuilt from its stored snapshot and events. A phase
// that was running when the process stopped is lost (07 § Errors), so the run comes back as
// ready (or completed, if it had ranked before) and can be tapped and ranked again.
export function loadRun(id: string): RunHandle | undefined {
  const snap = store.loadSnapshot(id);
  if (!snap) return undefined;
  const h = new RunHandle(snap);
  h.events = store.events(id);
  h.startedAt = snap.createdAt;
  if (snap.status === "created" || snap.status === "researching" || snap.status === "ranking") {
    snap.status = snap.paths ? "completed" : "ready";
  }
  h.phase = h.events.some(e => e.type === "run.started" && e.phase === 2) ? 2 : 1;
  h.research.abort();                     // nothing to stop: research isn't running in this process
  return h;
}

setRunLoader(loadRun);

// A run leaves the registry 1 hour after its last activity; getRun rebuilds it on demand.
export function sweepRegistry(now = Date.now()) {
  for (const [id, h] of registry) {
    const last = h.startedAt + (h.events.at(-1)?.t ?? 0);
    if (now - last > IDLE_MS && h.subs.size === 0 && !isActive(h)) registry.delete(id);
  }
}
