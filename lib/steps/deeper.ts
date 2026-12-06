// The go-deeper pass (dev/docs/05-pipeline.md § Step 4 → Go deeper, D50). On demand only, never in
// phase 1: one bounded search one step further out, so a chain A → B → C → D can be found when the
// one-hop paths are weak. Two kinds of work share one queue and one budget (DEEPER_MS):
//  a. the beam: each live target's strongest ring-1 people (not A's taps), each searched with their
//     own first-wave queries (waveQueries, their org in every query, D30) for a few pages; people
//     linked to them join the target's list as ring 2 (via them).
//  b. out from A's people: "{B}" "{C}" for each tapped B and ring-1 C (strongest C first), and
//     "{B}" "{D org}"; a checked B–C edge makes the chain.
// Every link goes through the normal extraction (acceptEdge, D42, the namesake guard, the people
// index), unchanged (rule 1). Results land in the snapshot as they arrive; a stop keeps them.
import { isFatal } from "../llm";
import { orbitObjective } from "../objectives";
import { normOrg } from "../people";
import { createQueue } from "../queue";
import { companyLink, publicStrength } from "../score";
import { search } from "../search";
import type { Edge, Person, RunSnapshot } from "../types";
import { focalOf, processResult, startOrbitState } from "./extract";
import { waveQueries } from "./4-orbit";
import { soft } from "./shared";
import { DEFAULT_TIES } from "./ties";
import type { StepCtx } from "./types";

export const DEEPER_MS = 30_000;      // the whole pass, research only; ranking and messages run after
export const BEAM = 3;                // ring-1 people expanded per target
export const BEAM_PAGES = 3;          // pages read around each of them
export const MAX_PAIR_QUERIES = 12;   // "{B}" "{C}" and "{B}" "{D org}" searches in all
export const PAIR_PAGES = 2;          // pages read per pair search
const TOP_N = 4;
const CONCURRENCY = 8;
const PAIR_PRIORITY = 100;            // A's own people first: a hit there is a chain at once
const BEAM_PRIORITY = 80;

export type DeeperPlan = {
  dIds: string[];
  beam: { dId: string; cId: string; queries: string[] }[];
  pairs: { bId: string; dId: string; focal: string; query: string }[];
};

export type DeeperOut = { added: string[]; queries: number; partial: boolean };

const edgesOf = (snap: Pick<RunSnapshot, "edges">, x: string, y: string): Edge[] =>
  snap.edges.filter(e => (e.from === x && e.to === y) || (e.from === y && e.to === x));

/** A ring-1 person's link strength to D: their verified edges, or the shared org (D46). */
export function ringStrength(snap: Pick<RunSnapshot, "edges" | "people" | "targets">, cId: string, dId: string): number {
  const e = edgesOf(snap, cId, dId);
  if (e.length) return publicStrength(e);
  const c = snap.people[cId], d = snap.people[dId];
  if (!c?.orgEvidence || !c.org || !d?.org || normOrg(c.org) !== normOrg(d.org)) return 0;
  return companyLink(c, d, snap.people, snap.targets.find(t => t.person.id === dId)?.sourceUrl).strength;
}

/** Ring-1 people of D (not ring 2, not A, a target or `skip`), strongest first. */
export function ringOne(snap: RunSnapshot, dId: string, skip: Set<string>): { id: string; strength: number }[] {
  const targets = new Set(snap.targets.map(t => t.person.id));
  return (snap.near[dId] ?? [])
    .filter(n => !n.depth && n.personId !== "a" && !targets.has(n.personId) && !skip.has(n.personId) && snap.people[n.personId])
    .map(n => ({ id: n.personId, strength: ringStrength(snap, n.personId, dId) }))
    .filter(x => x.strength > 0)
    .sort((x, y) => y.strength - x.strength);
}

const q = (s: string) => `"${s.replace(/"/g, "").trim()}"`;

/**
 * What the pass will search, decided in code before anything runs (deterministic): the live
 * (non-stale) targets, or just `dId`; each one's top BEAM ring-1 people with an org (the namesake
 * guard needs one) who A hasn't tapped; and up to MAX_PAIR_QUERIES pair searches, each B with each
 * target's org first, then B with each ring-1 C by C's strength.
 */
export function planDeeper(snap: RunSnapshot, only?: string): DeeperPlan {
  const live = snap.targets.filter(t => !t.stale && (!only || t.person.id === only)).map(t => t.person.id);
  const dIds = live.length ? live : snap.targets.filter(t => !only || t.person.id === only).map(t => t.person.id);
  const tapped = Object.keys(snap.knows).filter(id => id !== "a" && snap.people[id]);
  const taps = new Set(tapped);
  const ties = snap.spec?.ties?.length ? snap.spec.ties : DEFAULT_TIES;
  const beam = dIds.flatMap(dId => ringOne(snap, dId, taps)
    .filter(c => snap.people[c.id].org)
    .slice(0, BEAM)
    .map(c => {
      const p = snap.people[c.id];
      // The org-ring queries (a LinkedIn title search, the org's team page) find colleagues, not links.
      const queries = waveQueries({ name: p.name, org: p.org, headline: p.headline }, ties).filter(x => !x.startsWith("site:") && !/ team OR about$/.test(x));
      return { dId, cId: c.id, queries };
    }));
  const targets = new Set(snap.targets.map(t => t.person.id));
  const orgs: DeeperPlan["pairs"] = [], pairs: (DeeperPlan["pairs"][number] & { s: number })[] = [];
  const seen = new Set<string>();
  for (const bId of tapped) {
    if (targets.has(bId)) continue;
    const b = snap.people[bId];
    for (const dId of dIds) {
      const org = snap.people[dId]?.org;
      if (org && !seen.has(`${bId}|${normOrg(org)}`)) {
        seen.add(`${bId}|${normOrg(org)}`);
        orgs.push({ bId, dId, focal: dId, query: `${q(b.name)} ${q(org)}` });
      }
      for (const c of ringOne(snap, dId, new Set([bId, ...taps]))) {
        if (edgesOf(snap, bId, c.id).length || seen.has(`${bId}|${c.id}`)) continue;
        seen.add(`${bId}|${c.id}`);
        pairs.push({ bId, dId, focal: c.id, query: `${q(b.name)} ${q(snap.people[c.id].name)}`, s: c.strength });
      }
    }
  }
  pairs.sort((x, y) => y.s - x.s);
  return { dIds, beam, pairs: [...orgs, ...pairs.map(({ s: _s, ...p }) => p)].slice(0, MAX_PAIR_QUERIES) };
}

const ringTwo = (snap: RunSnapshot) => new Set(Object.values(snap.near).flat().filter(n => n.depth === 2).map(n => n.personId));

/**
 * Runs the plan inside `ctx.signal` (the runner combines it with DEEPER_MS). Pages go through
 * processResult like any orbit page. Returns the people it added to ring 2.
 */
export async function deeperResearch(ctx: StepCtx, plan: DeeperPlan): Promise<DeeperOut> {
  const before = ringTwo(ctx.snap);
  const caps: Record<string, number> = {};
  for (const b of plan.beam) caps[`deeper:${b.dId}:${b.cId}`] = BEAM_PAGES;
  plan.pairs.forEach((_, i) => { caps[`pair:${i}`] = PAIR_PAGES; });
  const queue = createQueue({ concurrency: CONCURRENCY, caps, isFatal });
  const st = startOrbitState(ctx, queue);
  const focal = (id: string) => focalOf(ctx.snap.people[id] ?? { id, name: id, aliases: [], handles: [], urls: [] } as Person);

  for (const [k, b] of plan.beam.entries()) {
    for (const [j, query] of b.queries.entries()) {
      queue.push({ priority: BEAM_PRIORITY - k, kind: "wave", dId: b.dId, run: async () => {
        const c = ctx.snap.people[b.cId];
        if (!c) return;
        const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, orbitObjective(c)), []);
        for (const r of results) queue.push({ priority: BEAM_PRIORITY - k, kind: "wave", dId: b.dId, run: async () => {
          await processResult(ctx, st, focal(b.cId), r, {
            capKey: `deeper:${b.dId}:${b.cId}`, allowOrgRing: false, foundVia: [`deeper:${b.cId}:wave${j + 1}`], ring2: { dId: b.dId },
          });
        } });
      } });
    }
  }
  for (const [i, p] of plan.pairs.entries()) {
    queue.push({ priority: PAIR_PRIORITY - i, kind: "wave", dId: p.dId, run: async () => {
      const f = ctx.snap.people[p.focal];
      if (!f) return;
      const results = await soft(() => search(p.query, TOP_N, ctx.signal, ctx.run, orbitObjective(f)), []);
      for (const r of results) queue.push({ priority: PAIR_PRIORITY - i, kind: "wave", dId: p.dId, run: async () => {
        // "{B}" "{D org}" reads the page for D, like an orbit page (a direct B–D link, or B's org);
        // "{B}" "{C}" reads it for C, so B linked to C lands as ring 2 of D, via C.
        const forD = p.focal === p.dId;
        await processResult(ctx, st, focal(p.focal), r, {
          capKey: `pair:${i}`, allowOrgRing: forD, foundVia: [`deeper:pair${i + 1}`], ...(forD ? {} : { ring2: { dId: p.dId } }),
        });
      } });
    } });
  }
  const queries = plan.pairs.length + plan.beam.reduce((n, b) => n + b.queries.length, 0);
  const stop = () => queue.stop();
  ctx.signal.addEventListener("abort", stop, { once: true });
  try {
    await Promise.race([queue.idle(), aborted(ctx.signal)]);
  } finally {
    ctx.signal.removeEventListener("abort", stop);
    queue.stop();
  }
  const fatal = queue.fatal();
  if (fatal) throw fatal;
  const added = [...ringTwo(ctx.snap)].filter(id => !before.has(id));
  return { added, queries, partial: ctx.signal.aborted };
}

// The pass stops at its budget: in-flight calls get the abort and end on their own; what has
// already been stored is kept.
function aborted(signal: AbortSignal): Promise<void> {
  return signal.aborted ? Promise.resolve() : new Promise(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
}
