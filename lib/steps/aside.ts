// A-side suggestions, "We think you know them" (dev/docs/05-pipeline.md § A-side suggestions,
// #14, D19). Cheap research on A's own public footprint, run inside the orbit queue at priority
// 90: A's links plus 2-3 searches, at most 8 pages, extracted with the orbit prompt (focal = A,
// no org ring). A checked A-person edge goes into snap.aLinked; when that person is also in a
// target's orbit, extract.ts emits person.suggested. It only suggests: a path needs a tap.
import { normName } from "../people";
import { registerOrbitWork, type OrbitQueue } from "../queue";
import { search } from "../search";
import type { RunSnapshot } from "../types";
import { focalOf, orbitState, processResult } from "./extract";
import { soft } from "./shared";
import type { StepCtx } from "./types";
import { asideObjective } from "../objectives";

export const ASIDE_PRIORITY = 90;
const TOP_N = 4;
const MAX_LINKS = 3;

/** The A-side queries: collabs and interviews by name, and the best handle for creators. */
export function asideQueries(snap: RunSnapshot): string[] {
  const a = snap.people.a;
  const out: string[] = [];
  // A one-word name finds strangers, not A.
  if (a && normName(a.name).split(" ").length >= 2) {
    out.push(`"${a.name}" collab OR collaboration OR "worked with" OR featuring`, `"${a.name}" podcast OR interview`);
  }
  const handle = a?.handles[0]?.replace(/^@/, "");
  if (snap.normalized?.isCreator && handle) out.push(`"${handle}"`);
  return out;
}

export function asideWork(q: OrbitQueue, ctx: StepCtx) {
  const st = orbitState(ctx);
  const a = ctx.snap.people.a;
  if (!st || !a) return;
  const focal = () => focalOf(ctx.snap.people.a);
  const page = (r: { url: string; snippet?: string; title?: string; publishedDate?: string }, via: string) => ({
    priority: ASIDE_PRIORITY, kind: "aside" as const,
    run: async () => { await processResult(ctx, st, focal(), r, { capKey: "aside", allowOrgRing: false, foundVia: [via] }); },
  });

  // A's own links were read (and cached) in step 1, so these cost one extraction each.
  ctx.snap.profile.links.slice(0, MAX_LINKS).forEach((url, i) => q.push(page({ url }, `A:link${i + 1}`)));
  asideQueries(ctx.snap).forEach((query, i) => q.push({
    priority: ASIDE_PRIORITY, kind: "aside",
    run: async () => {
      if (q.pagesLeft("aside") <= 0) return;
      const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, asideObjective(ctx.snap.people.a ?? a)), []);
      for (const r of results) q.push(page(r, `A:q${i + 1}`));
    },
  }));
}

registerOrbitWork(asideWork);
