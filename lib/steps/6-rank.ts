// Stub (#6): #15 replaces this file. Emits an empty ranking so the client sees the phase-2 shape.
import { stubStep } from "./_stub";

export const rank = stubStep("rank", "Ranking your paths", 12_000, 15, async ctx => {
  ctx.snap.paths = [];
  ctx.run.emit({ type: "path.ranked", paths: [], people: {} });
});
