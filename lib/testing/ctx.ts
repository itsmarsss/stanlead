// Test helpers so a step can be unit-tested without the runner.
import { RunHandle } from "../registry";
import type { RunEvent } from "../events";
import type { Profile, RunSnapshot, RunStats, StepId } from "../types";
import type { StepCtx } from "../steps/types";

export function emptySnapshot(profile: Profile, goal: string): RunSnapshot {
  return {
    id: "r_test", runKey: "test", status: "created", createdAt: 0,
    profile, goal,
    targets: [],
    // A's person id is always "a" (05 § People index).
    people: { a: { id: "a", name: profile.name, aliases: [], handles: [], urls: [...profile.links] } },
    edges: [], near: {}, aLinked: {}, suggested: {}, knows: {}, dismissed: [],
    parsedNotes: {}, hooks: {}, messages: {},
    stats: { pagesRead: 0, edgesVerified: 0, edgesRejected: 0, people: 0, ms: 0 },
    stepTimings: {}, rejected: [],
  };
}

const DEFAULT_PROFILE: Profile = { name: "Test User", about: "test profile", links: [] };

// Unlike the runner, bumpStats here emits on every call so tests can assert on it.
export function makeTestCtx(
  snap: Partial<RunSnapshot> = {},
  opts: { step?: StepId; signal?: AbortSignal } = {},
): { ctx: StepCtx; events: RunEvent[] } {
  const full: RunSnapshot = { ...emptySnapshot(snap.profile ?? DEFAULT_PROFILE, snap.goal ?? "test goal"), ...snap };
  const run = new RunHandle(full);
  const events: RunEvent[] = [];
  run.subscribe(-1, e => events.push(e));
  const step = opts.step ?? "orbit";

  const ctx: StepCtx = {
    run,
    snap: full,
    signal: opts.signal ?? new AbortController().signal,
    progress: (message, url) => { run.emit(url ? { type: "step.progress", step, message, url } : { type: "step.progress", step, message }); },
    bumpStats: (d: Partial<RunStats>) => {
      const s = full.stats;
      for (const k of Object.keys(d) as (keyof RunStats)[]) s[k] += d[k] ?? 0;
      run.emit({ type: "stats", stats: { ...s } });
    },
  };
  return { ctx, events };
}
