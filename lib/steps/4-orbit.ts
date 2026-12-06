// Step 4 · Orbit research (dev/docs/05-pipeline.md § Step 4, #13, D14, D23, D24). The people
// around each target, each linked by a checked quote, streamed as person.near. One priority
// queue runs each target's first wave, one lead-following round per target, and whatever other
// issues register (A side #14 at 90, hooks #16 at 10). Pages are capped per target. Leads run
// in lead-affinity order (D39): code scores each proposed lead toward A's world. Names the user
// said they know (D49) are searched against each target first, above everything else.
import { affinityNote, footprintOf, leadDomain, pagesByDomain, rankLeads } from "../affinity";
import { getEnv } from "../env";
import { HOOK_PAGES } from "../hooks";
import { sleep } from "../http";
import { isFatal, llm } from "../llm";
import { leadsPrompt } from "../prompts/leads";
import { createQueue, orbitRegistrars, type OrbitWork } from "../queue";
import { canonicalUrl, search, type SearchResult } from "../search";
import type { KnownMatch } from "../boosters";
import type { KnownName, Person, RunSnapshot } from "../types";
import { findName, norm, pageNamesOrg, tok } from "../verify";
import { normName, normOrg } from "../people";
import { DEFAULT_TIES, MAX_TIES } from "./ties";
import { focalOf, headlineOrgs, processResult, startOrbitState, type OrbitState } from "./extract";
import { soft } from "./shared";
import type { Step, StepCtx } from "./types";
import { aOrgs } from "./aside";
import "./hooks-prefetch";
import { leadObjective, orbitObjective } from "../objectives";

export { registerOrbitWork } from "../queue";

const TIMEOUT_MS = 40_000;
const WAVE_PRIORITY = [100, 80, 70];
const LEAD_PRIORITY = 60;
const KNOWN_PRIORITY = 110;    // names the user said they know (D49): above every wave and lead
const KNOWN_PAGES = 3;         // pages per known name per target, on their own budget
const TOP_N = 4;
const MAX_LEADS = 3;
const LEAD_RESERVE = 3;        // of each target's 10 pages, kept for its lead round
const DRAIN_MS = 3_000;        // at the timeout, in-flight work gets this long to finish
const ABORT_GRACE_MS = 1_000;  // after Find my path, stop waiting for stragglers
const CONCURRENCY = 8;

// Top-up (D58). Live r_cbb7d407ebf7 (Dec 6) ended with 2 people around 3 targets: namesake pages
// had used each target's 10 pages while well-anchored results were still queued behind the cap.
// So at the halfway point a target with fewer than TOPUP_MIN_NEAR people near it gets, once,
// TOPUP_PAGES more pages, the results the cap turned away first, and up to TOPUP_MS more time.
const TOPUP_MIN_NEAR = 3;      // fewer than this reads as an empty orbit on screen ("2 people near any of them")
const TOPUP_PAGES = 6;         // about one more wave query's worth of reads, on top of the 10 per target
const TOPUP_MS = 20_000;       // two page deadlines (D37, 10 s each): room for a slow read plus its extraction
const MIN_EXTEND_MS = 5_000;   // less than this finishes no read + extraction: grant the pages, not the time
const TOPUP_PRIORITY = 105;    // above every wave (a thin target first), below known names (110)
// Phase 1's worst case before the top-up: the sum of its step budgets (8 + 12 + 24 + 40 s). The
// extra time comes only out of what steps 1-3 left unused, so phase 1 never runs longer than it could.
export const PHASE1_MAX_MS = 84_000;

export const orbit: Step = {
  id: "orbit",
  label: "Mapping who's around them",
  timeoutMs: TIMEOUT_MS,
  run,
};

/** First-wave queries for one target (05 § Step 4 → First-wave queries). */
export function waveQueries(d: Pick<Person, "name" | "org"> & { headline?: string }, ties: string[] = DEFAULT_TIES): string[] {
  const n = `"${d.name}"`;
  // A company named in the headline that isn't the org (a founder's own firm) gets a query too.
  const own = headlineOrgs(d.headline).filter(h => !d.org || normOrg(h) !== normOrg(d.org)).slice(0, 1).map(h => `${n} "${h}"`);
  if (d.org) {
    const o = `"${d.org}"`;
    // The org goes in every name query: a name alone finds namesakes (live run, Dec 5: "Rachel
    // Aaron" found a novelist, an "Aaron's" campaign and "Ms. Rachel", and nothing about BYOMA).
    // The second finds colleagues from LinkedIn result titles ("Name - Role at Org"), read as
    // snippets only, never fetched (D17). It runs early: a company site often lists nobody below
    // the founders, and namesake pages from the name queries can use up the page cap first.
    // The middle queries are the goal's own kinds of tie (spec.ties, D34): case studies and
    // clients for an agency, panels and podcasts for a creator. Never hard-coded to one field.
    return [`${n} ${o}`, ...own, `site:linkedin.com/in ${o}`, ...ties.slice(0, MAX_TIES).map(t => `${n} ${o} ${t}`), `${o} team OR about`];
  }
  return [n, ...ties.slice(0, MAX_TIES).map(t => `${n} ${t}`), `${n} team OR company OR agency`];
}

/**
 * Queries for one name the user said they know, against one target (D49): the name with the
 * target's org, with the target's name, and with a company the headline names that isn't the org.
 */
export function knownQueries(name: string, d: Pick<Person, "name" | "org"> & { headline?: string }): string[] {
  const n = `"${name.replace(/"/g, "").trim()}"`;
  const own = headlineOrgs(d.headline).filter(h => !d.org || normOrg(h) !== normOrg(d.org)).slice(0, 1);
  return [...(d.org ? [d.org] : []), d.name, ...own].map(x => `${n} "${x.replace(/"/g, "")}"`);
}

/**
 * Did a known name's org search find anything (D58)? Only then are the per-target searches
 * ("{name}" "{D}", "{name}" "{headline company}") worth running: a result whose title or snippet
 * names the person in full and the org. In r_cbb7d407ebf7, 4 names x 3 targets ran ~22 searches
 * and none named both; in r_8ae5c1d11bdf every "Nicolas Grasset" "Shopify" result did.
 */
export function knownFound(name: string, org: string, results: Pick<SearchResult, "title" | "snippet" | "url">[]): boolean {
  return results.some(r => {
    const text = `${r.title}\n${r.snippet ?? ""}`;
    return findName(name, [], text) >= 0 && pageNamesOrg({ text }, org);
  });
}

/**
 * How much longer a top-up may keep the orbit going (D58): TOPUP_MS, cut so phase 1 ends inside
 * PHASE1_MAX_MS of the run's start; 0 when what's left is under MIN_EXTEND_MS.
 */
export function topUpMs(orbitStartedAt: number, runStartedAt: number): number {
  const ms = Math.min(TOPUP_MS, PHASE1_MAX_MS - (orbitStartedAt - runStartedAt) - TIMEOUT_MS);
  return ms >= MIN_EXTEND_MS ? ms : 0;
}

/** The targets a top-up is for (D58): fewer than TOPUP_MIN_NEAR people near them so far. */
export function thinTargets(snap: Pick<RunSnapshot, "targets" | "near" | "people">): string[] {
  return snap.targets.map(t => t.person.id).filter(id => snap.people[id] && (snap.near[id]?.length ?? 0) < TOPUP_MIN_NEAR);
}

/**
 * The given name this person is (D49): the normalised full name (two or more tokens) equals their
 * name or an alias, the way network memory matches (lib/memory.ts matchKnown).
 */
export function givenFor(given: KnownName[] | undefined, p: Pick<Person, "name" | "aliases">): KnownName | undefined {
  const names = new Set([p.name, ...p.aliases].map(normName).filter(n => n.split(" ").length >= 2));
  return given?.find(k => names.has(normName(k.name)));
}

/** The given names that match no target and nobody around one. */
export function unmatchedKnows(snap: Pick<RunSnapshot, "knowsGiven" | "targets" | "near" | "people">): string[] {
  const ids = new Set([...snap.targets.map(t => t.person.id), ...Object.values(snap.near).flat().map(n => n.personId)]);
  const people = [...ids].map(id => snap.people[id]).filter((p): p is Person => !!p);
  return (snap.knowsGiven ?? []).filter(k => !people.some(p => givenFor([k], p))).map(k => k.name.trim());
}

async function run(ctx: StepCtx) {
  const targets = ctx.snap.targets;
  if (!targets.length) return;
  const t0 = Date.now();
  const env = getEnv();
  const given = (ctx.snap.knowsGiven ?? []).filter(k => normName(k.name).split(" ").length >= 2);
  // Imported late: boosters imports the runner.
  const boosters = given.length ? await import("../boosters") : undefined;
  const known = new Map<string, KnownMatch>();
  // A given person's own LinkedIn profile is checked by matchKnown, never read for a target.
  const isGivenProfile = (r: SearchResult) => !!boosters && given.some(k => boosters.ownProfile(k.name, [r]).urls.length > 0);
  const caps: Record<string, number> = { aside: env.MAX_PAGES_ASIDE };
  for (const t of targets) {
    caps[t.person.id] = env.MAX_PAGES_PER_TARGET;
    caps[`hooks:${t.person.id}`] = HOOK_PAGES;     // the hooks prefetch (#16) has its own budget
    caps[`knows:${t.person.id}`] = KNOWN_PAGES * given.length;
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

  // Results a target's page cap turned away, in the order they came, until its top-up (D58).
  const spilled = new Map<string, (() => Promise<unknown>)[]>();
  const topped = new Set<string>();
  const spill = (dId: string, reserve: number, again: () => Promise<unknown>) => {
    if (topped.has(dId) || ctx.signal.aborted || q.pagesLeft(dId) > reserve) return;
    spilled.set(dId, [...(spilled.get(dId) ?? []), again]);
  };

  // Each target's first wave; a page found by a wave query is more wave work for that target.
  const wave = (dId: string, priority: number, run: () => Promise<void>): OrbitWork => {
    waveLeft.set(dId, (waveLeft.get(dId) ?? 0) + 1);
    return { priority, kind: "wave", dId, run };
  };
  targets.forEach((t, i) => {
    const priority = WAVE_PRIORITY[i] ?? WAVE_PRIORITY.at(-1)! - i;
    waveQueries(t.person, ctx.snap.spec?.ties?.length ? ctx.snap.spec.ties : DEFAULT_TIES).forEach((query, k) => q.push(wave(t.person.id, priority, async () => {
      const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, orbitObjective(t.person)), []);
      for (const r of results) {
        if (isGivenProfile(r)) continue;
        const read = (reserve: number) => processResult(ctx, st, focal(ctx, t.person.id), r, {
          capKey: t.person.id, reserve, allowOrgRing: true, foundVia: [`D${i + 1}:wave${k + 1}`],
        });
        q.push(wave(t.person.id, priority, async () => {
          if (!(await read(LEAD_RESERVE))) spill(t.person.id, LEAD_RESERVE, () => read(0));
        }));
      }
    })));
  });

  // Names the user said they know (D49), first. Every name's searches run before anything else;
  // when the last one returns, matchKnown checks every target against every result's title and
  // snippet (search order, then rank), so cold and warm runs agree whatever returned first, and
  // only then are the pages read, in that same order, under the page cap. The person's own
  // LinkedIn results were already checked and are never read as pages: a garbled title would
  // pass the colleague check for an org that isn't theirs (live round six).
  // D58: each name is searched against each org once (targets at the same org share it), and
  // against a target's name or headline company only when that org search named both, or when
  // the target has no org. Each search still fills its fixed (name, target, query) slot.
  const slots = given.map(k => targets.map(t => knownQueries(k.name, t.person).map(() => [] as SearchResult[])));
  let searchesLeft = 0;
  let settled = false;
  const announced = new Set<string>();
  const settle = () => {
    if (settled || !boosters) return;
    settled = true;
    given.forEach((k, n) => {
      const m = boosters.matchKnown(k.name, targets.map(t => ({ id: t.person.id, org: ctx.snap.people[t.person.id]?.org ?? t.person.org })), slots[n]);
      known.set(k.name, m);
      for (const { dId, proof } of m.atOrg) for (const e of boosters.knownToOrgRing(ctx.run, dId, proof)) ctx.run.emit(e);
      const own = new Set(m.own);
      targets.forEach((t, i) => slots[n][i].forEach((results, j) => results.forEach(r => {
        if (own.has(canonicalUrl(r.url))) return;
        q.push({ priority: KNOWN_PRIORITY, kind: "wave", run: async () => {
          await processResult(ctx, st, focal(ctx, t.person.id), r, { capKey: `knows:${t.person.id}`, allowOrgRing: true, foundVia: [`D${i + 1}:know${j + 1}`] });
        } });
      })));
    });
  };
  const knownSearch = (n: number, i: number, query: string, done: (results: SearchResult[]) => void) => {
    searchesLeft++;
    q.push({
      priority: KNOWN_PRIORITY, kind: "wave",
      run: async () => {
        const k = given[n];
        if (!announced.has(k.name)) { announced.add(k.name); ctx.progress(`Checking ${k.name.trim()}, who you said you know`); }
        done(await soft(() => search(query, TOP_N, ctx.signal, ctx.run, orbitObjective(targets[i].person)), []));
        // Follow-up searches were pushed (and counted) by `done` before this one is let go.
        if (--searchesLeft === 0) settle();
      },
    });
  };
  const perTarget = (n: number, i: number, from: number) =>
    knownQueries(given[n].name, targets[i].person).slice(from).forEach((query, j) => knownSearch(n, i, query, r => { slots[n][i][from + j] = r; }));
  given.forEach((k, n) => {
    const byOrg = new Map<string, number[]>();
    targets.forEach((t, i) => {
      if (!t.person.org) return perTarget(n, i, 0);
      const key = normOrg(t.person.org) || t.person.org.trim().toLowerCase();
      byOrg.set(key, [...(byOrg.get(key) ?? []), i]);
    });
    for (const group of byOrg.values()) {
      const lead = group[0];
      knownSearch(n, lead, knownQueries(k.name, targets[lead].person)[0], results => {
        for (const i of group) {
          slots[n][i][0] = results;
          if (knownFound(k.name, targets[i].person.org!, results)) perTarget(n, i, 1);
        }
      });
    }
  });

  function scheduleLead(dId: string) {
    if (leadsQueued.has(dId) || q.stopped()) return;
    leadsQueued.add(dId);
    const i = targets.findIndex(t => t.person.id === dId);
    q.push({ priority: LEAD_PRIORITY - Math.max(0, i), kind: "lead", dId, run: () => followLeads(ctx, st, dId, i, spill) });
  }

  for (const register of orbitRegistrars()) register(q, ctx);

  // D58: at the halfway point, each target with too few people near it gets its top-up, once:
  // more pages, the results its cap turned away (first, above the waves), and more time when
  // phase 1 has it. From the usual drain point on, only the topped-up targets' work runs.
  let endMs = TIMEOUT_MS;
  let drain: ReturnType<typeof setTimeout> | undefined;
  const topUp = () => {
    const thin = thinTargets(ctx.snap);
    if (!thin.length || q.stopped()) return;
    const extra = ctx.extend ? topUpMs(t0, ctx.run.startedAt) : 0;
    for (const dId of thin) {
      topped.add(dId);
      q.grant(dId, TOPUP_PAGES);
      for (const again of (spilled.get(dId) ?? []).slice(0, TOPUP_PAGES)) q.push(wave(dId, TOPUP_PRIORITY, async () => { await again(); }));
      const name = ctx.snap.people[dId]?.name ?? dId;
      const near = ctx.snap.near[dId]?.length ?? 0;
      ctx.progress(`Looking harder around ${name}: ${near === 0 ? "nobody" : near === 1 ? "1 person" : `${near} people`} so far`);
      ctx.run.emit({ type: "debug", kind: "page", detail: {
        tag: "orbit:topup", cache: false, ms: Date.now() - t0,
        note: `${name}: ${near} near, +${TOPUP_PAGES} pages, ${spilled.get(dId)?.length ?? 0} turned away, +${Math.round(extra / 1000)} s`,
      } });
    }
    spilled.clear();
    if (!extra) return;
    ctx.extend!(extra);
    endMs = TIMEOUT_MS + extra;
    clearTimeout(drain);
    drain = setTimeout(() => {
      q.keepOnly(w => !!w.dId && topped.has(w.dId) && (w.kind === "wave" || w.kind === "lead"));
      drain = setTimeout(() => q.stop(), endMs - TIMEOUT_MS);
    }, Math.max(0, t0 + TIMEOUT_MS - DRAIN_MS - Date.now()));
  };
  const half = setTimeout(() => { targets.forEach(t => scheduleLead(t.person.id)); topUp(); }, TIMEOUT_MS / 2);
  drain = setTimeout(() => q.stop(), TIMEOUT_MS - DRAIN_MS);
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
  if (given.length) {
    settle();
    await reportUnmatched(ctx, given, known);
  }
  const fatal = q.fatal();
  if (fatal) throw fatal;
}

// D49: a given name found near no target is recorded, with one feed line saying what was checked.
// The user said they know them, so they are still tapped, as A's own declaration: no ring, no
// edge, so no path goes through them (rules 1 and 2), with their own org and headline when their
// profile was found, never the target's.
async function reportUnmatched(ctx: StepCtx, given: KnownName[], known: Map<string, KnownMatch>) {
  const missing = unmatchedKnows(ctx.snap);
  ctx.snap.knowsUnmatched = missing;
  const { declareKnown } = await import("../boosters");
  const n = ctx.snap.targets.length;
  for (const name of missing) {
    ctx.progress(`Checked ${name} against ${n} target${n === 1 ? "" : "s"}: no public link found`);
    const k = given.find(g => normName(g.name) === normName(name));
    const m = k && known.get(k.name);
    const p = k && declareKnown(ctx.run, k, m?.profile);
    if (!p) continue;
    const at = [p.headline, p.org].filter(Boolean).join(" at ");
    ctx.progress(`Tapped ${p.name}: you said you know them${at ? ` (${at})` : ""}, no public link to a target`);
  }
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

/**
 * What a lead query must name to be about this target, not a namesake (D30): the target's org,
 * someone already verified as linked to them, or the title of a page where such a link was
 * verified ("Creator Week 2025 panel speakers" follows the panel page Maya was verified on).
 * With nothing to check against, every lead runs; the extraction checks still apply.
 */
export type LeadAnchors = { names: string[]; titles: string[] };

export function leadAnchors(ctx: Pick<StepCtx, "snap">, d: Pick<Person, "id" | "org">, titleOf: (url: string) => string): LeadAnchors {
  const edges = ctx.snap.edges.filter(e => e.from === d.id || e.to === d.id);
  const linked = edges.map(e => ctx.snap.people[e.from === d.id ? e.to : e.from]?.name).filter((n): n is string => !!n);
  return {
    names: [...(d.org ? [d.org] : []), ...linked],
    titles: edges.map(e => titleOf(e.evidenceUrl)).filter(Boolean),
  };
}

const LEAD_STOP = new Set(["with", "from", "about", "this", "that", "their", "episode", "podcast", "interview", "panel", "guests", "team", "page"]);
const titleWords = (s: string) => tok(norm(s)).filter(w => (w.length >= 4 || /^\d{4}$/.test(w)) && !LEAD_STOP.has(w));

export function leadOnTarget(q: string, a: LeadAnchors): boolean {
  if (!a.names.length && !a.titles.length) return true;
  if (a.names.some(n => pageNamesOrg({ text: q }, n))) return true;
  const qw = new Set(titleWords(q));
  return a.titles.some(t => titleWords(t).filter(w => qw.has(w)).length >= 2);
}

/**
 * The leads in the order they run (D39): highest affinity to A's world first, ties in the
 * model's order, each with the feed line that explains it. Deterministic: code ranks, the
 * model only proposed. `read` is every page the run has read so far.
 */
export function orderLeads(snap: StepCtx["snap"], leads: { q: string; lead: string }[], read: { url: string; title: string }[]) {
  const fp = footprintOf(snap, aOrgs(snap));
  const byDomain = pagesByDomain(read.map(r => r.url));
  const withDomain = leads.map(l => ({ ...l, domain: leadDomain(l, read) }));
  return rankLeads(withDomain, fp, byDomain).map(l => {
    const label = l.lead.trim() || l.q.trim();
    const note = affinityNote(l.affinity);
    return { ...l, label, feed: `Following lead: ${label}${note ? ` — ${note}` : ""}` };
  });
}

/** One lead-following round for a target (05 § Step 4 → Lead-following round, D24). */
async function followLeads(ctx: StepCtx, st: OrbitState, dId: string, i: number, spill?: (dId: string, reserve: number, again: () => Promise<unknown>) => void) {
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
    prompt: leadsPrompt.build({ name: d.name, headline: d.headline, org: d.org, found, titles: titles.filter(t => t.title), read: titles.map(t => t.url) }),
  }, ctx.run);
  const base = LEAD_PRIORITY - Math.max(0, i);
  const anchors = leadAnchors(ctx, d, titleOf);
  const proposed = (out?.queries ?? []).filter(l => l.q.trim() && leadOnTarget(l.q, anchors));
  // Each page once, whichever target or side read it.
  const read = [...new Map([...st.titles.values()].flat().map(t => [t.url, t])).values()];
  for (const [k, lead] of orderLeads(ctx.snap, proposed, read).slice(0, MAX_LEADS).entries()) {
    if (ctx.signal.aborted || st.q.stopped()) break;
    // Queue priority = base + affinity: the lead closest to A's world is read first.
    const priority = base + lead.affinity.score;
    ctx.progress(lead.feed);
    st.q.push({
      priority, kind: "lead", dId,
      run: async () => {
        const results = await soft(() => search(lead.q, TOP_N, ctx.signal, ctx.run, leadObjective(d, lead.label)), []);
        for (const r of results) {
          const read = () => processResult(ctx, st, focal(ctx, dId), r, { capKey: dId, allowOrgRing: true, foundVia: [`D${i + 1}:lead${k + 1}`] });
          st.q.push({
            priority, kind: "lead", dId,
            run: async () => { if (!(await read())) spill?.(dId, 0, read); },
          });
        }
      },
    });
  }
}
