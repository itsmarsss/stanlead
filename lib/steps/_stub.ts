// Shared body for the stub steps (#6). Each step issue replaces its own N-name.ts file;
// delete this once no step uses it.
import { sleep } from "../http";
import type { Step } from "./types";
import type { StepId } from "../types";

// A short, abortable pause so the stub flow visibly streams and "Find my path" can stop
// research mid-phase, as it will on real steps.
const PHASE1_MS = 1_000;
const PHASE2_MS = 200;

export function stubStep(id: StepId, label: string, timeoutMs: number, issue: number, extra?: Step["run"]): Step {
  const phase1 = id === "profile" || id === "spec" || id === "targets" || id === "orbit";
  return {
    id, label, timeoutMs,
    async run(ctx) {
      ctx.progress(`TODO #${issue}`);
      await extra?.(ctx);
      await sleep(phase1 ? PHASE1_MS : PHASE2_MS, ctx.signal);
    },
  };
}
