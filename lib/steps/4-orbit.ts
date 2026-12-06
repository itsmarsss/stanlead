// Step 4 · Orbit research (dev/docs/05-pipeline.md § Step 4, #13, D14, D23, D24). The people
// around each target, each linked by a checked quote, streamed as person.near. One priority
// queue runs each target's first wave, one lead-following round per target, and whatever other
// issues register (A side #14 at 90, hooks #16 at 10). Pages are capped per target.
import { getEnv } from "../env";
import { HOOK_PAGES } from "../hooks";
import { sleep } from "../http";
import { isFatal, llm } from "../llm";
import { leadsPrompt } from "../prompts/leads";
import { createQueue, orbitRegistrars, type OrbitWork } from "../queue";
import { search } from "../search";
import type { Person } from "../types";
import { focalOf, processResult, startOrbitState, type OrbitState } from "./extract";
import { soft } from "./shared";
import type { Step, StepCtx } from "./types";
import "./aside";
import "./hooks-prefetch";
import { leadObjective, orbitObjective } from "../objectives";

export { registerOrbitWork } from "../queue";

const TIMEOUT_MS = 40_000;
const WAVE_PRIORITY = [100, 80, 70];
const LEAD_PRIORITY = 60;
const TOP_N = 4;
const MAX_LEADS = 3;
const LEAD_RESERVE = 3;        // of each target's 10 pages, kept for its lead round
const DRAIN_MS = 3_000;        // at the timeout, in-flight work gets this long to finish
const ABORT_GRACE_MS = 1_000;  // after Find my path, stop waiting for stragglers
const CONCURRENCY = 8;

export const orbit: Step = {
  id: "orbit",
  label: "Mapping who's around them",
  timeoutMs: TIMEOUT_MS,
  run,
};

/** First-wave queries for one target (05 § Step 4 → First-wave queries). */
export function waveQueries(d: Pick<Person, "name" | "org">): string[] {
  const n = `"${d.name}"`;
  if (d.org) {
    const o = `"${d.org}"`;
    // The org rides along on every query: names collide (see aboutFocal in extract.ts).
    return [`${n} ${o}`, `${n} ${o} podcast OR interview OR panel`, `${n} ${o} partnered OR collaborated OR campaign`, `${o} team OR about`];
  }
  return [n, `${n} podcast OR interview`, `${n} collab OR "worked with" OR featuring`, `${n} team OR manager OR agency`];
}

async function run(ctx: StepCtx) {
  const targets = ctx.snap.targets;
  if (!targets.length) return;
  const env = getEnv();
  const caps: Record<string, number> = { aside: env.MAX_PAGES_ASIDE };
  for (const t of targets) {
    caps[t.person.id] = env.MAX_PAGES_PER_TARGET;
    caps[`hooks:${t.person.id}`] = HOOK_PAGES;     // the hooks prefetch (#16) has its own budget
  }

  const waveLeft = new Map<string, number>();
  const leadsQueued = new Set<string>();
  const q = createQueue({
    concurrency: CONCURRENCY, caps, isFatal,
    onSettled: w => {
      if (w.kind !== "wave" || !w.dId) return;
      const left = (waveLeft.get(w.dId) ?? 1) - 1;
      waveLeft.set(w.dId, left);
      if (left === 0) scheduleLead(w.dId);
    },
  });
  const st = startOrbitState(ctx, q);

  // Each target's first wave; a page found by a wave query is more wave work for that target.
  const wave = (dId: string, priority: number, run: () => Promise<void>): OrbitWork => {
    waveLeft.set(dId, (waveLeft.get(dId) ?? 0) + 1);
    return { priority, kind: "wave", dId, run };
  };
  targets.forEach((t, i) => {
    const priority = WAVE_PRIORITY[i] ?? WAVE_PRIORITY.at(-1)! - i;
    waveQueries(t.person).forEach((query, k) => q.push(wave(t.person.id, priority, async () => {
      const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, orbitObjective(t.person)), []);
      for (const r of results) {
        q.push(wave(t.person.id, priority, async () => {
          await processResult(ctx, st, focal(ctx, t.person.id), r, {
            capKey: t.person.id, reserve: LEAD_RESERVE, allowOrgRing: true, foundVia: [`D${i + 1}:wave${k + 1}`],
          });
        }));
      }
    })));
  });

  function scheduleLead(dId: string) {
    if (leadsQueued.has(dId) || q.stopped()) return;
    leadsQueued.add(dId);
    const i = targets.findIndex(t => t.person.id === dId);
    q.push({ priority: LEAD_PRIORITY - Math.max(0, i), kind: "lead", dId, run: () => followLeads(ctx, st, dId, i) });
  }

  for (const register of orbitRegistrars()) register(q, ctx);

  const half = setTimeout(() => targets.forEach(t => scheduleLead(t.person.id)), TIMEOUT_MS / 2);
  const drain = setTimeout(() => q.stop(), TIMEOUT_MS - DRAIN_MS);
  const stopNow = () => q.stop();
  ctx.signal.addEventListener("abort", stopNow, { once: true });
  try {
    await Promise.race([q.idle(), abortedThenGrace(ctx.signal)]);
  } finally {
    clearTimeout(half);
    clearTimeout(drain);
    ctx.signal.removeEventListener("abort", stopNow);
    q.stop();
  }
  const fatal = q.fatal();
  if (fatal) throw fatal;
}

// The target as it is now: merges and later mentions may have added aliases or handles.
function focal(ctx: StepCtx, dId: string) {
  const p = ctx.snap.people[dId] ?? ctx.snap.targets.find(t => t.person.id === dId)!.person;
  return focalOf(p);
}

// Find my path stops new work at once; in-flight calls get the abort signal and end within
// about a second. Never resolves while research is running normally.
async function abortedThenGrace(signal: AbortSignal): Promise<void> {
  if (!signal.aborted) await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
  await sleep(ABORT_GRACE_MS);
}

/** One lead-following round for a target (05 § Step 4 → Lead-following round, D24). */
async function followLeads(ctx: StepCtx, st: OrbitState, dId: string, i: number) {
  const d = ctx.snap.people[dId];
  if (!d) return;
  const titles = st.titles.get(dId) ?? [];
  const titleOf = (url: string) => titles.find(t => t.url === url)?.title ?? "";
  const found = ctx.snap.edges
    .filter(e => e.from === dId || e.to === dId)
    .map(e => ({ relation: e.relation, quote: e.evidenceQuote, title: titleOf(e.evidenceUrl), url: e.evidenceUrl }));
  if (!found.length && !titles.some(t => t.title)) return;

  const out = await llm({
    tier: "fast", tag: "leads", signal: ctx.signal, schema: leadsPrompt.schema,
    prompt: leadsPrompt.build({ name: d.name, headline: d.headline, found, titles: titles.filter(t => t.title), read: titles.map(t => t.url) }),
  }, ctx.run);
  const priority = LEAD_PRIORITY - Math.max(0, i);
  for (const [k, lead] of (out?.queries ?? []).slice(0, MAX_LEADS).entries()) {
    if (!lead.q.trim() || ctx.signal.aborted || st.q.stopped()) break;
    ctx.progress(`Following lead: ${lead.lead.trim() || lead.q.trim()}`);
    st.q.push({
      priority, kind: "lead", dId,
      run: async () => {
        const results = await soft(() => search(lead.q, TOP_N, ctx.signal, ctx.run, leadObjective(d, lead.lead.trim() || lead.q.trim())), []);
        for (const r of results) {
          st.q.push({
            priority, kind: "lead", dId,
            run: async () => { await processResult(ctx, st, focal(ctx, dId), r, { capKey: dId, allowOrgRing: true, foundVia: [`D${i + 1}:lead${k + 1}`] }); },
          });
        }
      },
    });
  }
}
