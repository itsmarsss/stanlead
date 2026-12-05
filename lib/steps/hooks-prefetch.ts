// Hooks prefetch (dev/docs/05-pipeline.md § Step 7 → Hooks, #16): during phase 1 the orbit queue
// gathers each target's hooks at priority 10, so it runs when the queue is otherwise idle. Pages
// come from the orbit's hooks:<dId> cap (3). Phase 2 reuses snap.hooks, or gathers what's missing.
import { hooksFor } from "../hooks";
import { registerOrbitWork, type OrbitQueue } from "../queue";
import { orbitState } from "./extract";
import type { StepCtx } from "./types";

export const HOOKS_PRIORITY = 10;

export const hooksCapKey = (dId: string) => `hooks:${dId}`;

export function hooksWork(q: OrbitQueue, ctx: StepCtx) {
  const st = orbitState(ctx);
  if (!st) return;
  for (const t of ctx.snap.targets) {
    const dId = t.person.id;
    if (ctx.snap.hooks[dId]) continue;
    q.push({
      priority: HOOKS_PRIORITY, kind: "hooks", dId,
      run: async () => {
        if (!ctx.snap.people[dId] || ctx.signal.aborted) return;   // merged away, or research stopped
        await hooksFor(ctx.run, dId, ctx.signal, {
          take: () => st.q.takePage(hooksCapKey(dId)),
          onPage: () => ctx.bumpStats({ pagesRead: 1 }),
        });
      },
    });
  }
}

registerOrbitWork(hooksWork);
