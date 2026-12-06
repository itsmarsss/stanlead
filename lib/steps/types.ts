// Step contract (dev/docs/05-pipeline.md § Runner → Step contract).
import type { RunHandle } from "../registry";
import type { RunSnapshot, RunStats, StepId } from "../types";

export type StepCtx = {
  run: RunHandle;
  snap: RunSnapshot;
  signal: AbortSignal;                         // phase abort + step timeout, combined
  progress(msg: string, url?: string): void;   // emits step.progress
  bumpStats(d: Partial<RunStats>): void;       // honesty counter; emits `stats` at most every 500 ms
  // Pushes the step's timeout back by `ms` (the orbit's top-up, D58). Optional: test contexts
  // and the deeper pass don't have it, and a step must work without it.
  extend?(ms: number): void;
};

export type Step = {
  id: StepId;
  label: string;          // shown in the feed, e.g. "Mapping who's around them"
  timeoutMs: number;
  run(ctx: StepCtx): Promise<void>;
};
