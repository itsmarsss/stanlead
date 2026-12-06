// Step 3 · Targets (dev/docs/05-pipeline.md § Step 3, #12, D16, D17, D23, D41). Turns the spec
// into 3 real, named targets: search, LinkedIn titles (never fetched), up to 12 pages through the
// people prompt, a quote check on every mention, filters, fit calls, then pick 3.
// Targets are emitted only after scoring, so a target never appears and then disappears.
// Deterministic given the same cached search, page and model replies (D41): pages are applied in
// search order, never arrival order, and the pick is a pure function of candidates and scores.
import { getEnv } from "../env";
import { fetchPage } from "../fetchPage";
import { anySignal, timeoutSignal } from "../http";
import { knownOrgIn, linkedInEvidenceText, linkedInTitle, parseLinkedInTitle, snippetHeadline, stripOrgNoise } from "../linkedin";
import { llm } from "../llm";
import { indexFor, normName, normOrg, sameOrg } from "../people";
import { fitPrompt, type FitPerson } from "../prompts/fit";
import { peoplePrompt } from "../prompts/people";
import { search, type SearchResult } from "../search";
import { attachPhoto } from "../photos";
import type { Page, Target, TargetSpec } from "../types";
import { findName, verifyQuote } from "../verify";
import { cleanOrg, inputs, templateSpec } from "./2-spec";
import { addMention, hasFullName, isA, reject, sentencesWith, soft } from "./shared";
import type { Step, StepCtx } from "./types";
import { targetsObjective } from "../objectives";

const TOP_N = 5;
const MAX_PAGES = 12;
// People sent to the fit call per round, taken one org at a time (byOrgTurns, D61). With Exa's
// LinkedIn results read, a round finds 30-40 people; 25 of them in 3 calls took 5.1 s where 8
// had taken 2.0 s. Before D61 a round rarely had more than 12.
const MAX_FIT = 12;
const MIN_FIT = 0.5;
// Fit calls per round: 5, two or three people each, so the slowest stays near 2 s (D61). A person's
// bucket comes from a hash of their id, so it doesn't move when someone else is added or arrives
// first, and the same candidates send the same prompts (D41).
const FIT_CHUNKS = 5;
// A must-have the model says a person violates caps their fit here, below MIN_FIT (D41).
const VIOLATION_CAP = 0.3;
const MAX_MUST_HAVE = 3;
// An org longer than this is a note or a list, not a name (live: "University of Toronto
// (Donnelly Centre…; Department of Molecular Genetics)" made a 120-character person id).
const MAX_ORG = 60;
// Round 2 sources sort after every round 1 source.
const ROUND2 = 10_000;
const NEAR = 600;
// Round 1's time windows (ms; exported so tests can shrink them). Searches get their own window,
// and extraction's 10 s starts when the first page can be read, not when the step starts: on a
// cold cache the 10 searches took ~7 s of a shared 10 s budget and only 3-7 pages were read
// (live round 3: 0 targets). `round1Ms` is a hard stop from the step's start that keeps the fit
// call and a retry inside the 24 s step.
export const budgets = { searchMs: 8_000, extractMs: 10_000, round1Ms: 14_000 };
// Round 1 stops extracting sooner once this many people with a name and an org are in, and at
// least MIN_PAGES pages (in search order) have been applied: enough to pick 3 from, and the time
// saved is what lets a retry round finish its own fit call.
const ENOUGH_CANDS = 12;
const MIN_PAGES = 10;
// Pages started as their search answers, before search order is known (so a slow search doesn't
// hold up reading). Only the top MAX_PAGES in search order are applied; the rest are abandoned.
const READ_AHEAD = 16;
const MAX_SEARCH_SOURCES = 8;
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

// named: index in spec.namedTargets, or -1. src: the source's place in search order (lower is a
// better-ranked result); the stable tie-break everywhere arrival order used to decide.
type Cand = { pid: string; name: string; role?: string; org?: string; url: string; quote: string; named: number; src: number; date?: string };
type Hit = SearchResult & { foundVia: string[] };

async function run(ctx: StepCtx) {
  const spec = ctx.snap.spec ?? templateSpec(inputs(ctx.snap).goal);
  const t0 = Date.now();
  const cands = new Map<string, Cand>();
  const scores: Scores = new Map();
  const read: Hit[] = [];
  const win1 = { searchMs: budgets.searchMs, extractMs: budgets.extractMs, hardMs: budgets.round1Ms };
  read.push(...await discover(ctx, spec, queriesFor(spec), cands, 0, ctx.signal, win1, () => enough(ctx, cands)));
  let r = await pick(ctx, spec, cands, scores);

  if (!r.picked.length && !ctx.snap.retriedTargets && !ctx.signal.aborted && spec.exampleOrgs.length) {
    ctx.snap.retriedTargets = true;
    ctx.progress("No clear target yet: searching the example organisations");
    // Live (Dec 6): an uncapped retry used up the step, its fit call never ran, and role matching
    // replaced the first round's model scores. Now it stops early and only new people are scored.
    const left = retryBudget(Date.now() - t0, r.fitMs);
    read.push(...await discover(ctx, spec, retryQueries(spec), cands, ROUND2, ctx.signal, { searchMs: left, extractMs: left, hardMs: left }));
    r = await pick(ctx, spec, cands, scores);
  }

  let picked = r.picked;
  if (!picked.length) {
    // Nobody reached the pick line: show the closest people found, flagged weak, rather than
    // nothing (live round 3, a1: 0 targets and an empty plan). Step 8 plans from these pages
    // when there's nobody at all.
    ctx.snap.searchSources = searchSources(read);
    picked = r.weak;
    if (picked.length) ctx.progress("No one clearly fits yet: showing the closest matches found");
  }

  for (const t of picked) {
    const p = ctx.snap.people[t.person.id];
    indexFor(ctx.run).seed({ id: p.id, name: p.name, aliases: p.aliases, handles: p.handles, ...(p.org ? { org: p.org } : {}) });
    const target: Target = { ...t, person: structuredClone(ctx.snap.people[p.id]) };
    ctx.snap.targets.push(target);
    ctx.run.emit({ type: "target.found", target });
  }
}

/** The pages read for names, in search order, as citable sources: url, its title as the quote, its date. */
export function searchSources(read: Pick<Hit, "url" | "title" | "snippet" | "publishedDate">[]): { url: string; quote: string; date?: string }[] {
  const seen = new Set<string>();
  return read.flatMap(r => {
    const quote = (r.title?.trim() || r.snippet?.trim().slice(0, 200) || "").replace(/\s+/g, " ");
    if (!quote || !/^https?:\/\//.test(r.url) || seen.has(r.url)) return [];
    seen.add(r.url);
    return [{ url: r.url, quote, ...(r.publishedDate ? { date: r.publishedDate.slice(0, 10) } : {}) }];
  }).slice(0, MAX_SEARCH_SOURCES);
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

type Win = { searchMs: number; extractMs: number; hardMs: number };
type Reading = { r: Hit; ctrl: AbortController; p: Promise<Read | null> };
const EMPTY: Read = { found: [], page: null };
const readable = (r: SearchResult) => !r.snippetOnly && !SKIP_PAGE.test(new URL(r.url).pathname);
const sameHit = (a: SearchResult, b: SearchResult) => a.snippet === b.snippet && a.title === b.title && a.publishedDate === b.publishedDate;

/**
 * Searches, LinkedIn titles and page reading for one round; returns the pages read, in search order.
 * Searches run under `win.searchMs`. A page starts reading as soon as its search answers (up to
 * READ_AHEAD before search order is known), and extraction ends `win.extractMs` after the first
 * page could be read, or `win.hardMs` after the round started. Results are still applied in
 * search order (D41): reading never waits for order, applying always does.
 */
async function discover(ctx: StepCtx, spec: TargetSpec, queries: string[], cands: Map<string, Cand>, base: number, outer: AbortSignal, win: Win, done?: () => boolean): Promise<Hit[]> {
  // `done` stops extraction early (pages in flight are abandoned); search results already in still count.
  const stop = new AbortController();
  const signal = anySignal(outer, stop.signal);
  const cut = new AbortController();
  const timers = [setTimeout(() => cut.abort(), win.hardMs)];
  const clock = () => { if (timers.length === 1) timers.push(setTimeout(() => cut.abort(), win.extractMs)); };
  const reading = anySignal(signal, cut.signal);
  const reads = new Map<string, Reading>();
  const startRead = (r: Hit) => {
    const ctrl = new AbortController();
    reads.set(r.url, { r, ctrl, p: readPage(ctx, spec, r, anySignal(reading, ctrl.signal)).catch(() => null) });
    clock();
  };
  const searchSignal = anySignal(signal, timeoutSignal(win.searchMs));
  const objective = targetsObjective(spec, ctx.snap.normalized?.goal.intent ?? ctx.snap.goal);
  try {
    const lists = await Promise.all(queries.map(q => soft(() => search(q, TOP_N, searchSignal, ctx.run, objective), []).then(rs => {
      for (const r of rs) if (readable(r) && !reads.has(r.url) && reads.size < READ_AHEAD && !reading.aborted) startRead({ ...r, foundVia: [q] });
      return rs.map(r => ({ ...r, q }));
    })));
    clock();
    const hits = new Map<string, Hit>();
    for (const r of lists.flat()) {
      const have = hits.get(r.url);
      if (have) { if (!have.foundVia.includes(r.q)) have.foundVia.push(r.q); continue; }
      const { q, ...rest } = r;
      hits.set(r.url, { ...rest, foundVia: [q] });
    }
    const all = [...hits.values()];
    const src = (r: Hit) => base + all.indexOf(r);

    // LinkedIn results: the title is the evidence, checked against title + snippet. No fetch, no LLM.
    // Known orgs read "Naturium Influencer Marketing Manager"; a title with no org still gets one
    // from the snippet's headline when it names a known org ("Senior Scientist at Princess Margaret…").
    const known = knownOrgs(spec);
    // Exa's bare-name titles are read with the snippet's headline (linkedInTitle, D61).
    for (const r of all.filter(r => r.snippetOnly)) {
      const t = linkedInTitle(r.title, r.snippet);
      const li = parseLinkedInTitle(t.title, r.url, known);
      if (!li) continue;
      const orgText = [li.headline, snippetHeadline(r.snippet)].filter(Boolean).join("\n");
      consider(ctx, spec, cands, { name: li.name, role: li.headline, org: li.org, url: r.url, quote: t.quote, src: src(r), orgText }, linkedInEvidenceText(r.title, r.snippet));
    }

    // Now search order is known: the top MAX_PAGES are read (a read started from a different
    // result for the same url is restarted, so the snippet and date are the in-order one's), and
    // reads outside them are abandoned.
    const pages = all.filter(readable).slice(0, MAX_PAGES);
    const keep = new Set(pages.map(r => r.url));
    for (const [url, rd] of reads) if (!keep.has(url)) rd.ctrl.abort();
    for (const r of pages) {
      const rd = reads.get(r.url);
      if (rd && sameHit(rd.r, r)) continue;
      rd?.ctrl.abort();
      startRead(r);
    }
    // Pages are applied in search order, not arrival order: page i's people go in only once pages
    // 0..i-1 are in, and the early stop counts that prefix only. So which 12 people stop round 1
    // never depends on which page happened to answer first (D41). On a timeout, every page that did
    // answer still counts, in search order.
    const results: (Read | undefined)[] = pages.map(() => undefined);
    let next = 0;
    const enoughNow = () => !!done?.() && next >= Math.min(MIN_PAGES, pages.length);
    const apply = (i: number) => {
      const { found, page } = results[i] ?? EMPTY;
      if (page) for (const m of found) consider(ctx, spec, cands, { ...m, src: src(pages[i]), orgText: [m.role, m.quote].filter(Boolean).join("\n") }, page.text, page);
    };
    if (enoughNow()) stop.abort();
    await Promise.all(pages.map((r, i) => reads.get(r.url)!.p.then(out => {
      if (stop.signal.aborted) return;
      results[i] = out ?? EMPTY;
      while (next < pages.length && results[next] && !stop.signal.aborted) {
        apply(next++);
        if (enoughNow()) stop.abort();
      }
    })));
    ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "targets:applied", cache: false, note: `${results.filter(x => x?.page).length}/${pages.length} pages applied, ${reads.size} started` } });

    addNamedFromResults(ctx, spec, cands, all, src);
    return pages.filter((_, i) => results[i]?.page);
  } finally {
    timers.forEach(clearTimeout);
    for (const rd of reads.values()) rd.ctrl.abort();
  }
}

type Read = { found: Omit<Found, "src">[]; page: Page } | { found: []; page: null };

async function readPage(ctx: StepCtx, spec: TargetSpec, r: Hit, signal: AbortSignal): Promise<Read | null> {
  const page = await soft(() => fetchPage(r.url, r.snippet, { signal, publishedDate: r.publishedDate, title: r.title, h: ctx.run }), null);
  if (!page || signal.aborted) return null;
  ctx.bumpStats({ pagesRead: 1 });
  const out = await llm({
    tier: "fast", tag: "people", signal, schema: peoplePrompt.schema,
    prompt: peoplePrompt.build({ roles: spec.roles, orgTypes: spec.orgTypes, url: page.url, text: page.text }),
  }, ctx.run);
  if (signal.aborted) return null;
  const date = page.date !== "unknown" ? page.date : r.publishedDate;
  return {
    page,
    found: (out?.people ?? []).map(p => ({ name: p.name, role: p.role ?? undefined, org: p.org ?? undefined, url: page.url, quote: p.quote, ...(date ? { date } : {}) })),
  };
}

// 05 § Step 3, item 6: a named target with no verified mention takes the best search result whose
// title or snippet names them; the quote is the sentence that contains the name.
function addNamedFromResults(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, results: Hit[], src: (r: Hit) => number) {
  spec.namedTargets.forEach((t, i) => {
    if ([...cands.values()].some(c => c.named === i)) return;
    for (const r of results) {
      const text = linkedInEvidenceText(r.title, r.snippet);
      for (const quote of sentencesWith(text, t.name)) {
        if (consider(ctx, spec, cands, { name: t.name, org: t.org, url: r.url, quote, src: src(r), ...(r.publishedDate ? { date: r.publishedDate } : {}) }, text)) return;
      }
    }
  });
}

// orgText: where a missing org may be read from (a known org named in the role, quote or snippet headline).
type Found = { name: string; role?: string; org?: string; url: string; quote: string; src: number; date?: string; orgText?: string };

/** The orgs a mention's text may name: the spec's example orgs and named targets' orgs, cleaned. */
export function knownOrgs(spec: Pick<TargetSpec, "exampleOrgs" | "namedTargets">): string[] {
  const all = [...spec.exampleOrgs, ...spec.namedTargets.flatMap(t => (t.org ? [t.org] : []))];
  return [...new Set(all.flatMap(o => { const c = targetOrg(o); return c ? [c] : []; }))];
}

/**
 * A mention's org: the one it came with, else a known org its role / quote / snippet headline
 * names (live round 4: "Assistant Professor … (Investigator, Lunenfeld-Tanenbaum Research
 * Institute)" had no org and was rejected as target_no_org). `via` says where it came from.
 */
export function mentionOrg(m: Pick<Found, "org" | "orgText">, known: string[]): { org?: string; via?: string } {
  const org = targetOrg(m.org);
  if (org || !m.orgText) return { org };
  const k = knownOrgIn(m.orgText, known);
  return k ? { org: k, via: "known org in text" } : {};
}

/** Checks one mention (quote on the page, name near it, filters) and adds it. True if kept. */
function consider(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, m: Found, text: string, page?: Page): boolean {
  const name = m.name.trim();
  if (!hasFullName(name) || isA(ctx, name)) return false;
  const { org, via } = mentionOrg(m, knownOrgs(spec));
  const aOrgs = (ctx.snap.normalized?.orgs ?? []).map(normOrg).filter(Boolean);
  if (org && aOrgs.includes(normOrg(org))) return false;
  const v = verifyQuote(m.quote, text);
  if (!v.ok) return false;
  const at = findName(name, [], text, v.at);
  if (at < 0 || Math.abs(at - v.at!) > NEAR) return false;

  const { id } = addMention(ctx, { name, role: m.role || undefined, org, url: m.url, quote: m.quote });
  if (via) ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "targets:org-from-text", cache: false, url: m.url, note: `${name} @ ${org} (${via})` } });
  // The centre node's photo (#27): only from a read page that names the target.
  if (page) attachPhoto(ctx.snap.people[id], page, name);
  const named = spec.namedTargets.findIndex(t => normName(t.name) === normName(name));
  const have = cands.get(id);
  const c: Cand = { pid: id, name, role: m.role || have?.role, org: org || have?.org, url: m.url, quote: m.quote, named: Math.max(named, have?.named ?? -1), src: m.src, ...(m.date ? { date: m.date } : {}) };
  if (!have || better(c, have)) cands.set(id, c);
  if (!have) ctx.progress(`Found ${name}${m.role ? `, ${m.role}` : ""}${org ? ` at ${org}` : ""}`, m.url);
  return true;
}

// Which of two mentions of one person a candidate keeps: named by the goal, then one with a role,
// then the better-ranked source. Never "whichever came first".
const better = (c: Cand, have: Cand) =>
  (c.named >= 0) !== (have.named >= 0) ? c.named >= 0
    : !!c.role !== !!have.role ? !!c.role
      : c.src < have.src;

/**
 * A target's org as a bare name (D41): emoji and hiring taglines removed (stripOrgNoise, D61), a
 * bracketed note removed (cleanOrg, as for the spec), the first of a ";" list, and nothing that's
 * still longer than a name. undefined when nothing's left.
 */
export function targetOrg(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let org = cleanOrg(stripOrgNoise(raw)) ?? "";
  org = org.split(/\s*;\s*/)[0].split(/\s*[([]/)[0].replace(/[,;:\s]+$/, "").trim();
  if (org.length > MAX_ORG) org = org.split(/\s*,\s*/)[0];
  return org && org.length <= MAX_ORG ? org : undefined;
}

type Score = { fit: number; reason: string };
type Scores = Map<string, Score>;

/**
 * Fit calls for the people not scored yet (at most MAX_FIT, one org at a time, in FIT_CHUNKS
 * stable buckets), then the pick (`choose`). Model scores are kept across rounds (`scores`); only
 * people the model never scored fall back to role matching (specFit).
 */
async function pick(ctx: StepCtx, spec: TargetSpec, cands: Map<string, Cand>, scores: Scores): Promise<{ picked: Target[]; weak: Target[]; fitMs: number | null }> {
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
  if (!live.length) return { picked: [], weak: [], fitMs: null };
  const ordered = [...live].sort(byOrder);
  const fresh = byOrgTurns(ordered.filter(c => !scores.has(c.pid))).slice(0, MAX_FIT);
  const pool = [...ordered.filter(c => scores.has(c.pid)), ...fresh];
  const { aboutA, goal } = inputs(ctx.snap);
  const mustHave = mustHaves(spec);
  const fit0 = Date.now();
  const outs = ctx.signal.aborted || !fresh.length ? [] : await Promise.all(fitChunks(fresh.map(toFitPerson)).map(people =>
    llm({
      tier: "strong", tag: "fit", signal: ctx.signal, schema: fitPrompt.schema,
      prompt: fitPrompt.build({ aboutA, intent: goal.intent, mustHave, prefer: spec.prefer, year: new Date().getUTCFullYear(), people }),
    }, ctx.run).then(out => ({ people, out }))));
  const fitMs = fresh.length ? Date.now() - fit0 : null;
  for (const { people, out } of outs) {
    if (!out) continue;     // failed or cut off: these people fall back to role matching
    const sent = new Set(people.map(p => p.id));
    for (const s of out.scores) if (sent.has(s.id)) scores.set(s.id, applyViolation(s));
    // Sent to a call that answered, but left out of its reply: not a fit.
    for (const id of sent) if (!scores.has(id)) scores.set(id, { fit: 0, reason: "Not scored" });
  }
  for (const c of fresh) if (c.named >= 0 && scores.has(c.pid)) scores.set(c.pid, namedFloor(scores.get(c.pid)!));
  const toTarget = ({ c, fit, reason }: { c: Cand; fit: number; reason: string }, weak: boolean): Target => ({
    person: ctx.snap.people[c.pid], fit: round(fit), fitReason: reason,
    sourceUrl: c.url, sourceQuote: c.quote, named: c.named >= 0, ...(weak ? { weak: true as const } : {}),
  });
  const n = getEnv().TARGETS;
  return { picked: choose(pool, scores, spec, n, goal.intent).map(x => toTarget(x, false)), weak: weakPicks(pool, scores, spec, n, goal.intent).map(x => toTarget(x, true)), fitMs };
}

const toFitPerson = (c: Cand): FitPerson => ({
  id: c.pid, name: c.name, role: c.role ?? null, org: c.org ?? null, quote: c.quote, named: c.named >= 0, ...(c.date ? { date: c.date } : {}),
});

/** The spec's must-haves as the fit prompt gets them: at most 3 short phrases. */
export function mustHaves(spec: Pick<TargetSpec, "mustHave">): string[] {
  return (spec.mustHave ?? []).map(m => m.replace(/\s+/g, " ").trim()).filter(m => m && m.length <= 80).slice(0, MAX_MUST_HAVE);
}

// A person the goal names IS the goal (live, Dec 6: "an intro to John Hu, the CEO of Stan" scored
// him 0.3 as "the target himself, not an intermediary", and every path went to his staff instead).
export const NAMED_FIT = 0.85;

/** A named target's fit is at least NAMED_FIT, unless a must-have or an outdated source capped it. */
export function namedFloor(s: Score): Score {
  if (/\((fails|outdated):/.test(s.reason)) return s;
  return s.fit >= NAMED_FIT ? s : { fit: NAMED_FIT, reason: s.reason };
}

/** A violated must-have caps the fit below MIN_FIT, whatever the model scored, and the reason names it. */
export function applyViolation(s: { fit: number; reason: string; violates?: string | null }): Score {
  const v = s.violates?.trim();
  if (!v) return { fit: s.fit, reason: s.reason };
  const reason = s.reason.toLowerCase().includes(v.toLowerCase()) ? s.reason : `${s.reason} (fails: ${v})`;
  return { fit: Math.min(s.fit, VIOLATION_CAP), reason };
}

/** FNV-1a: a stable bucket for an id, the same on every run and machine. */
function bucket(id: string, n: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return (h >>> 0) % n;
}

/** People split into at most FIT_CHUNKS fit calls by a hash of their id, each sorted by id: the same people always make the same prompts. */
export function fitChunks<T extends { id: string }>(people: T[], n = FIT_CHUNKS): T[][] {
  const chunks: T[][] = Array.from({ length: n }, () => []);
  for (const p of [...people].sort((a, b) => a.id.localeCompare(b.id))) chunks[bucket(p.id, n)].push(p);
  return chunks.filter(c => c.length);
}

/**
 * The pick, a pure function of the candidates, their scores and the spec (D41): named targets
 * first (in the goal's order), then the highest fit >= MIN_FIT, ties by source order then id.
 * Someone the model never scored (every call failed or ran out of time) is ranked by role
 * matching (specFit), not arrival order: the first live run picked three founders that way while
 * a Director of Brand Marketing sat unscored.
 */
export function choose(cands: Cand[], scores: Scores, spec: PickSpec, n: number, intent = ""): { c: Cand; fit: number; reason: string }[] {
  const { fitOf, reasonOf } = scorers(scores, spec);
  const named = cands.filter(c => c.named >= 0).sort((a, b) => a.named - b.named || byOrder(a, b));
  const rest = cands.filter(c => c.named < 0 && fitOf(c) >= MIN_FIT).sort((a, b) => fitOf(b) - fitOf(a) || byOrder(a, b));
  return spread(distinctPeople([...named, ...rest]), n, fitOf, focusOrgs(spec, intent)).map(c => ({ c, fit: fitOf(c), reason: reasonOf(c) }));
}

/**
 * When nobody reaches MIN_FIT: the best-scored candidates anyway (fit above 0, highest first, ties
 * by search order then id), shown as weak targets. Pure, like `choose`, and spread the same way.
 */
export function weakPicks(cands: Cand[], scores: Scores, spec: PickSpec, n: number, intent = ""): { c: Cand; fit: number; reason: string }[] {
  const { fitOf, reasonOf } = scorers(scores, spec);
  const ranked = cands.filter(c => fitOf(c) > 0).sort((a, b) => fitOf(b) - fitOf(a) || byOrder(a, b));
  return spread(distinctPeople(ranked), n, fitOf, focusOrgs(spec, intent)).map(c => ({ c, fit: fitOf(c), reason: reasonOf(c) }));
}

/**
 * The fit call's candidates one org at a time (D61): the first of each org in `ordered` order,
 * then the second of each, and so on; a named person is an org of their own. Cutting this list at
 * MAX_FIT keeps every org in the pool instead of the first query's org filling it. Pure.
 */
export function byOrgTurns<T extends Pick<Cand, "org" | "named">>(ordered: T[]): T[] {
  const groups: T[][] = [];
  for (const c of ordered) {
    const g = c.named >= 0 || !c.org ? undefined : groups.find(g => g[0].named < 0 && g[0].org && sameOrg(g[0].org, c.org));
    if (g) g.push(c); else groups.push([c]);
  }
  const out: T[] = [];
  for (let i = 0; out.length < ordered.length; i++) for (const g of groups) if (g[i]) out.push(g[i]);
  return out;
}

type PickSpec = Pick<TargetSpec, "roles" | "exampleOrgs"> & Partial<Pick<TargetSpec, "mustHave" | "namedTargets">>;

// A second target at an org already picked counts its fit this much lower for each one there
// (D61): a 0.85 second Wealthsimple loses to a 0.65 at another org, not to a 0.55.
export const REPEAT_PENALTY = 0.25;

/**
 * The org spread (D61, from Tim's proposal): picks in `ranked` order, except that each target
 * already at an org lowers the next one there by REPEAT_PENALTY. A person the goal names, and an
 * org the goal itself is about (`focus`), are never lowered, so "a PM at Shopify" keeps all three
 * at Shopify. With no one else above the line, a second at the same org is still picked: fewer
 * targets is worse than two at one org. Pure; ties keep `ranked` order. Returned named first,
 * then by fit, as before.
 */
export function spread<T extends Pick<Cand, "org" | "named">>(ranked: T[], n: number, fitOf: (c: T) => number, focus: (org?: string) => boolean): T[] {
  const pool = [...ranked], out: T[] = [];
  while (out.length < n && pool.length) {
    let best = 0, top = -Infinity;
    pool.forEach((c, i) => {
      const repeats = c.named >= 0 || focus(c.org) ? 0 : out.filter(o => o.org && c.org && sameOrg(o.org, c.org)).length;
      const s = c.named >= 0 ? Infinity : fitOf(c) - REPEAT_PENALTY * repeats;
      if (s > top) { top = s; best = i; }
    });
    out.push(pool.splice(best, 1)[0]);
  }
  return out.sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
}

/**
 * Whether an org is one the goal is about: a named target's org, or an org whose name (or first
 * word, 4+ letters) the goal or a must-have says ("product manager at Shopify", "works on MrBeast
 * videos"). A false match only switches the spread off for that org.
 */
export function focusOrgs(spec: Partial<Pick<TargetSpec, "mustHave" | "namedTargets">>, intent: string): (org?: string) => boolean {
  const text = ` ${normOrg([intent, ...(spec.mustHave ?? [])].join(" "))} `;
  const named = (spec.namedTargets ?? []).flatMap(t => (t.org ? [t.org] : []));
  return org => {
    const n = normOrg(org ?? "");
    if (!n) return false;
    const first = n.split(" ")[0];
    return named.some(o => sameOrg(o, org)) || text.includes(` ${n} `) || (first.length >= 4 && text.includes(` ${first} `));
  };
}

function scorers(scores: Scores, spec: Pick<TargetSpec, "roles" | "exampleOrgs">) {
  return {
    fitOf: (c: Cand) => scores.get(c.pid)?.fit ?? specFit(c, spec),
    reasonOf: (c: Cand) => scores.get(c.pid)?.reason ??
      (c.role ? `${c.role}${c.org ? ` at ${c.org}` : ""} (matched on role, not model-scored)` : "Not scored"),
  };
}

// Named and with a role first, then search order, then id: never arrival order.
const rank = (c: Cand) => (c.named >= 0 ? 2 : 0) + (c.role ? 1 : 0);
const byOrder = (a: Cand, b: Cand) => rank(b) - rank(a) || a.src - b.src || a.pid.localeCompare(b.pid);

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
