// Step 3 · Targets (dev/docs/05-pipeline.md § Step 3, #12, D16, D17, D23). Turns the spec into
// 3 real, named targets: search, LinkedIn titles (never fetched), up to 12 pages through the
// people prompt, a quote check on every mention, filters, one fit call, then pick 3.
// Targets are emitted only after scoring, so a target never appears and then disappears.
import { getEnv } from "../env";
import { fetchPage } from "../fetchPage";
import { anySignal, timeoutSignal } from "../http";
import { linkedInEvidenceText, parseLinkedInTitle } from "../linkedin";
import { llm } from "../llm";
import { indexFor, normName, normOrg } from "../people";
import { fitPrompt, type FitPerson } from "../prompts/fit";
import { peoplePrompt } from "../prompts/people";
import { search, type SearchResult } from "../search";
import { attachPhoto } from "../photos";
import type { Page, Target, TargetSpec } from "../types";
import { findName, verifyQuote } from "../verify";
import { inputs, templateSpec } from "./2-spec";
import { addMention, hasFullName, isA, reject, sentencesWith, soft } from "./shared";
import type { Step, StepCtx } from "./types";
import { targetsObjective } from "../objectives";

const TOP_N = 5;
const MAX_PAGES = 12;
const MAX_FIT = 25;
const MIN_FIT = 0.5;
const NEAR = 600;
// Extraction stops here so the strong fit call (~8–12 s for 25 people, measured live) fits in the 24 s step ("score whoever has been extracted").
const EXTRACT_MS = 10_000;
// Round 1 stops extracting sooner once this many people with a name and an org are in: enough
// to pick 3 from, and the time saved is what lets a retry round finish its own fit call.
const ENOUGH_CANDS = 12;
const STEP_MS = 24_000;
// The retry round stops extracting early enough for its fit call to finish: as long as round 1's
// fit call took plus a margin (never under MIN_FIT_RESERVE_MS), or FIT_RESERVE_MS when round 1
// had nobody to score. Round 1 ending ~18–22 s in used to leave the retry a 2 s floor and an
// aborted fit call (review of #65).
const FIT_RESERVE_MS = 8_000;
const MIN_FIT_RESERVE_MS = 4_000;
const FIT_MARGIN_MS = 1_500;
const MIN_RETRY_MS = 2_000;
const SKIP_PAGE = /\/(contact|contact-us|directory|search)(\/|$)/i;

export const targets: Step = {
  id: "targets",
  label: "Finding who can say yes",
  timeoutMs: STEP_MS,
  run,
};

type Cand = { pid: string; name: string; role?: string; org?: string; url: string; quote: string; named: number };   // named: index in spec.namedTargets, or -1
type Hit = SearchResult & { foundVia: string[] };

async function run(ctx: StepCtx) {
  const spec = ctx.snap.spec ?? templateSpec(inputs(ctx.snap).goal);
  const t0 = Date.now();
  const cands = new Map<string, Cand>();
  const scores: Scores = new Map();
  await discover(ctx, spec, queriesFor(spec), cands, anySignal(ctx.signal, timeoutSignal(EXTRACT_MS)), () => enough(ctx, cands));
  const r1 = await pick(ctx, spec, cands, scores);
  let picked = r1.picked;

  if (!picked.length && !ctx.snap.retriedTargets && !ctx.signal.aborted && spec.exampleOrgs.length) {
    ctx.snap.retriedTargets = true;
    ctx.progress("No clear target yet: searching the example organisations");
    // Live (Dec 6): an uncapped retry used up the step, its fit call never ran, and role matching
    // replaced the first round's model scores. Now it stops early and only new people are scored.
    const left = retryBudget(Date.now() - t0, r1.fitMs);
    await discover(ctx, spec, retryQueries(spec), cands, anySignal(ctx.signal, timeoutSignal(left)));
    picked = (await pick(ctx, spec, cands, scores)).picked;
  }

  for (const t of picked) {
    const p = ctx.snap.people[t.person.id];
    indexFor(ctx.run).seed({ id: p.id, name: p.name, aliases: p.aliases, handles: p.handles, ...(p.org ? { org: p.org } : {}) });
    const target: Target = { ...t, person: structuredClone(ctx.snap.people[p.id]) };
    ctx.snap.targets.push(target);
    ctx.run.emit({ type: "target.found", target });
  }
}

/** How long the retry round may extract, given the time used so far and round 1's fit call (null: none ran). */
export function retryBudget(elapsedMs: number, fitMs: number | null): number {
  const reserve = fitMs === null ? FIT_RESERVE_MS : Math.max(MIN_FIT_RESERVE_MS, fitMs + FIT_MARGIN_MS);
  return Math.max(MIN_RETRY_MS, STEP_MS - elapsedMs - reserve);
}

// A candidate the fit call can pick: named by the goal, or with an org (D30).
const pickable = (ctx: StepCtx, c: Cand) => c.named >= 0 || !!(c.org || ctx.snap.people[c.pid]?.org);
const enough = (ctx: StepCtx, cands: Map<string, Cand>) => [...cands.values()].filter(c => pickable(ctx, c)).length >= ENOUGH_CANDS;

/** spec.queries, plus "{name}" and "{name}" "{org}" (or interview OR podcast) per named target, named first. */
export function queriesFor(spec: TargetSpec): string[] {
  const named = spec.namedTargets.flatMap(t => [`"${t.name}"`, t.org ? `"${t.name}" "${t.org}"` : `"${t.name}" interview OR podcast`]);
  return dedupe([...named, ...spec.queries]);
}

/** The second try when nothing qualified: 4 queries from the example orgs (05 § Step 3, item 11). */
export function retryQueries(spec: TargetSpec): string[] {
  const role = spec.roles[0] ?? "founder";
  return dedupe(spec.exampleOrgs.slice(0, 2).flatMap(org => [`"${org}" team OR about`, `site:linkedin.com/in "${role}" "${org}"`]));
}

async function discover(ctx: StepCtx, spec: TargetSpec, queries: string[], cands: Map<string, Cand>, outer: AbortSignal, done?: () => boolean) {
  // `done` stops extraction early (pages in flight are abandoned); search results already in still count.
  const stop = new AbortController();
  const signal = anySignal(outer, stop.signal);
  const lists = await Promise.all(queries.map(q => soft(() => search(q, TOP_N, signal, ctx.run, targetsObjective(spec, ctx.snap.normalized?.goal.intent ?? ctx.snap.goal)), []).then(rs => rs.map(r => ({ ...r, q })))));
  const hits = new Map<string, Hit>();
  for (const r of lists.flat()) {
    const have = hits.get(r.url);
    if (have) { if (!have.foundVia.includes(r.q)) have.foundVia.push(r.q); continue; }
    const { q, ...rest } = r;
    hits.set(r.url, { ...rest, foundVia: [q] });
  }
  const all = [...hits.values()];

  // LinkedIn results: the title is the evidence, checked against title + snippet. No fetch, no LLM.
  for (const r of all.filter(r => r.snippetOnly)) {
    const li = parseLinkedInTitle(r.title, r.url);
    if (!li) continue;
    consider(ctx, spec, cands, { name: li.name, role: li.headline, org: li.org, url: r.url, quote: r.title }, linkedInEvidenceText(r.title, r.snippet));
  }

  const pages = all.filter(r => !r.snippetOnly && !SKIP_PAGE.test(new URL(r.url).pathname)).slice(0, MAX_PAGES);
  if (done?.()) stop.abort();
  await Promise.all(pages.map(r => readPage(ctx, spec, cands, r, signal).then(() => { if (done?.()) stop.abort(); })));

  addNamedFromResults(ctx, spec, cands, all);
}

async function readPage(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, r: Hit, signal: AbortSignal) {
  const page = await soft(() => fetchPage(r.url, r.snippet, { signal, publishedDate: r.publishedDate, title: r.title, h: ctx.run }), null);
  if (!page || signal.aborted) return;
  ctx.bumpStats({ pagesRead: 1 });
  const out = await llm({
    tier: "fast", tag: "people", signal, schema: peoplePrompt.schema,
    prompt: peoplePrompt.build({ roles: spec.roles, orgTypes: spec.orgTypes, url: page.url, text: page.text }),
  }, ctx.run);
  for (const p of out?.people ?? []) {
    consider(ctx, spec, cands, { name: p.name, role: p.role ?? undefined, org: p.org ?? undefined, url: page.url, quote: p.quote }, page.text, page);
  }
}

// 05 § Step 3, item 6: a named target with no verified mention takes the best search result whose
// title or snippet names them; the quote is the sentence that contains the name.
function addNamedFromResults(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, results: Hit[]) {
  spec.namedTargets.forEach((t, i) => {
    if ([...cands.values()].some(c => c.named === i)) return;
    for (const r of results) {
      const text = linkedInEvidenceText(r.title, r.snippet);
      for (const quote of sentencesWith(text, t.name)) {
        if (consider(ctx, spec, cands, { name: t.name, org: t.org, url: r.url, quote }, text)) return;
      }
    }
  });
}

type Found = { name: string; role?: string; org?: string; url: string; quote: string };

/** Checks one mention (quote on the page, name near it, filters) and adds it. True if kept. */
function consider(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, m: Found, text: string, page?: Page): boolean {
  const name = m.name.trim();
  if (!hasFullName(name) || isA(ctx, name)) return false;
  const aOrgs = (ctx.snap.normalized?.orgs ?? []).map(normOrg).filter(Boolean);
  if (m.org && aOrgs.includes(normOrg(m.org))) return false;
  const v = verifyQuote(m.quote, text);
  if (!v.ok) return false;
  const at = findName(name, [], text, v.at);
  if (at < 0 || Math.abs(at - v.at!) > NEAR) return false;

  const { id } = addMention(ctx, { name, role: m.role || undefined, org: m.org || undefined, url: m.url, quote: m.quote });
  // The centre node's photo (#27): only from a read page that names the target.
  if (page) attachPhoto(ctx.snap.people[id], page, name);
  const named = spec.namedTargets.findIndex(t => normName(t.name) === normName(name));
  const have = cands.get(id);
  if (!have || (!have.role && m.role) || (have.named < 0 && named >= 0)) {
    cands.set(id, { pid: id, name, role: m.role || have?.role, org: m.org || have?.org, url: m.url, quote: m.quote, named: Math.max(named, have?.named ?? -1) });
  }
  if (!have) ctx.progress(`Found ${name}${m.role ? `, ${m.role}` : ""}${m.org ? ` at ${m.org}` : ""}`, m.url);
  return true;
}

type Scores = Map<string, { fit: number; reason: string }>;

/**
 * One strong-model fit call for the people not scored yet (at most 25), then named targets first
 * and the best fit ≥ 0.5. Model scores are kept across calls (`scores`); only people the model
 * never scored fall back to role matching (specFit).
 */
async function pick(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, scores: Scores): Promise<{ picked: Target[]; fitMs: number | null }> {
  // Merges can retire ids; follow them to the surviving person.
  const found = [...cands.values()].filter(c => ctx.snap.people[c.pid]);
  // An unnamed candidate needs an org: it's the only thing that tells their pages apart from a
  // namesake's (D30). People the goal names are kept with or without one. The others are recorded
  // as rejected (once) and never sent to the fit call.
  for (const c of found) {
    if (pickable(ctx, c) || ctx.snap.rejected.some(r => r.reason === "target_no_org" && r.to === c.pid)) continue;
    reject(ctx, { url: c.url, from: "targets", to: c.pid, quote: c.quote, reason: "target_no_org" });
  }
  const live = found.filter(c => pickable(ctx, c));
  if (!live.length) return { picked: [], fitMs: null };
  // A stable order (not arrival order), so a re-run sends the same prompt and hits the cache.
  const ordered = [...live].sort((a, b) => rank(b) - rank(a) || a.pid.localeCompare(b.pid));
  const fresh = ordered.filter(c => !scores.has(c.pid)).slice(0, MAX_FIT);
  const scored = [...ordered.filter(c => scores.has(c.pid)), ...fresh];
  const people: FitPerson[] = fresh.map(c => ({ id: c.pid, name: c.name, role: c.role ?? null, org: c.org ?? null, quote: c.quote, named: c.named >= 0 }));
  const { aboutA, goal } = inputs(ctx.snap);
  const fit0 = Date.now();
  const out = ctx.signal.aborted || !people.length ? null : await llm({
    tier: "strong", tag: "fit", signal: ctx.signal, schema: fitPrompt.schema,
    prompt: fitPrompt.build({ aboutA, intent: goal.intent, people }),
  }, ctx.run);
  const fitMs = people.length ? Date.now() - fit0 : null;
  const sent = new Set(people.map(p => p.id));
  for (const s of out?.scores ?? []) if (sent.has(s.id)) scores.set(s.id, { fit: s.fit, reason: s.reason });
  // Someone the model never scored (the call failed or ran out of time) is ranked by how well
  // they match the spec, not by arrival order (the first live run picked three founders this way
  // while a Director of Brand Marketing sat unscored). Someone it scored keeps that score.
  const unscored = (c: Cand) => !scores.has(c.pid) && !(out && sent.has(c.pid));
  const fitOf = (c: Cand) => scores.get(c.pid)?.fit ?? (unscored(c) ? specFit(c, spec) : 0);
  const reasonOf = (c: Cand) => scores.get(c.pid)?.reason ??
    (c.role ? `${c.role}${c.org ? ` at ${c.org}` : ""}${unscored(c) ? " (matched on role, not model-scored)" : ""}` : "Not scored");

  const named = scored.filter(c => c.named >= 0).sort((a, b) => a.named - b.named);
  const rest = scored.filter(c => c.named < 0 && fitOf(c) >= MIN_FIT).sort((a, b) => fitOf(b) - fitOf(a));
  const picked = distinctPeople([...named, ...rest]).slice(0, getEnv().TARGETS).map(c => ({
    person: ctx.snap.people[c.pid], fit: round(fitOf(c)), fitReason: reasonOf(c),
    sourceUrl: c.url, sourceQuote: c.quote, named: c.named >= 0,
  }));
  return { picked, fitMs };
}

const rank = (c: Cand) => (c.named >= 0 ? 2 : 0) + (c.role ? 1 : 0);

// One target per real person: "Bill Baker @ Consonant" and "Bill Baker @ Consonant Skincare"
// are the same founder (seen live). Same name + orgs where one's words contain the other's.
export function distinctPeople<T extends Pick<Cand, "name" | "org">>(cs: T[]): T[] {
  const out: T[] = [];
  const words = (o?: string) => new Set(normOrg(o ?? "").split(" ").filter(Boolean));
  const sameOrg = (a?: string, b?: string) => {
    const x = words(a), y = words(b);
    if (!x.size || !y.size) return true;
    const [small, big] = x.size <= y.size ? [x, y] : [y, x];
    return [...small].every(w => big.has(w));
  };
  for (const c of cs) {
    if (!out.some(o => normName(o.name) === normName(c.name) && sameOrg(o.org, c.org))) out.push(c);
  }
  return out;
}

const ROLE_STOP = new Set(["and", "of", "the", "at", "for", "a", "an", "small", "indie", "brands", "brand", "manager", "lead", "head"]);
const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !ROLE_STOP.has(w)));

/** Deterministic fallback fit (0.3–1): role words shared with spec.roles, an example org, a known org. */
export function specFit(c: Pick<Cand, "role" | "org">, spec: Pick<TargetSpec, "roles" | "exampleOrgs">): number {
  const role = tokens(c.role ?? "");
  const want = new Set(spec.roles.flatMap(r => [...tokens(r)]));
  const shared = [...role].filter(w => want.has(w)).length;
  const exampleOrg = !!c.org && spec.exampleOrgs.some(o => normOrg(o) === normOrg(c.org!));
  return Math.min(1, 0.3 + Math.min(shared, 2) * 0.15 + (exampleOrg ? 0.2 : 0) + (c.org ? 0.1 : 0));
}
const round = (x: number) => Math.round(x * 100) / 100;

function dedupe(qs: string[]): string[] {
  const seen = new Set<string>();
  return qs.filter(q => { const k = q.trim().toLowerCase(); return k && !seen.has(k) && seen.add(k); });
}
