// Step 6 · Rank (dev/docs/05-pipeline.md § Step 6, § Graph, § Scoring, D22, D26, #15).
// Late merges, then targets re-checked against their own latest posts (D47), then paths through
// tapped people only, scored, the top 5 kept with variety, a one-line reason each (template when
// the model fails), and path.ranked with only their people.
import { createHash } from "node:crypto";
import { buildGraph, findPaths } from "../graph";
import { anySignal, timeoutSignal } from "../http";
import { llm } from "../llm";
import { applyMerge, indexFor } from "../people";
import { departureIn, refitPrompt, type RefitTarget } from "../prompts/refit";
import type { RunHandle } from "../registry";
import { orientLinks, RELATION_VERB, whyPrompt, type WhyOut, type WhyPath } from "../prompts/why";
import { jargonIn, whyInverted, whyPronoun } from "../messages.lint";
import { hopEdges, linkEdges, pickTop, ratePath, RELATION_PHRASE, weakOrgPath } from "../score";
import { canonicalUrl, domainOf } from "../search";
import type { Path, Person, RunSnapshot, Target, TargetStale } from "../types";
import { soft } from "./shared";
import type { Step, StepCtx } from "./types";

const TOP = 5;
const WHY_WORDS = 40;
// A target whose own post contradicts the fit ranks as if its fit were at most this (D47).
export const STALE_FIT = 0.3;
// The refit's share of the step's 12 s: on timeout nothing changes and the why still has time.
const REFIT_MS = 4_000;

export const rank: Step = {
  id: "rank",
  label: "Ranking your paths",
  timeoutMs: 12_000,
  run,
};

async function run(ctx: StepCtx) {
  const snap = ctx.snap;
  delete snap.fallback;                // from an earlier Find my path with no paths
  for (const m of indexFor(ctx.run).finalPass()) {
    applyMerge(snap, m.into, m.from);
    ctx.run.emit({ type: "people.merged", into: m.into, from: m.from });
  }
  await refit(ctx);

  const top = rankPaths(snap);
  if (!top.length) {
    snap.paths = [];
    ctx.run.emit({ type: "path.ranked", paths: [], people: {} });
    return;
  }
  ctx.progress(`Explaining ${top.length === 1 ? "your path" : `your top ${top.length} paths`}`);
  const why = await explain(ctx, top);
  const paths = top.map(p => ({ ...p, why: why.get(p.id) ?? templateWhy(p, snap) }));
  snap.paths = paths;
  ctx.run.emit({ type: "path.ranked", paths, people: peopleOn(paths, snap.people) });
}

/** buildGraph → findPaths → ratePath → pickTop (pure; the why is filled in afterwards). */
export function rankPaths(snap: RunSnapshot): Path[] {
  const g = buildGraph(snap.people, snap.edges);
  const fit = new Map(snap.targets.map(t => [t.person.id, t.stale ? Math.min(t.fit, STALE_FIT) : t.fit]));
  const source = new Map(snap.targets.map(t => [t.person.id, t.sourceUrl]));
  const stale = new Set(snap.targets.filter(t => t.stale).map(t => t.person.id));
  const raw = findPaths(g, "a", snap.targets.map(t => t.person.id), snap.knows);
  const rated = raw.map(p => ratePath(p, {
    fit: fit.get(p.nodes.at(-1)!) ?? 0, people: snap.people, knows: snap.knows, notes: snap.parsedNotes,
    dSourceUrl: source.get(p.nodes.at(-1)!),
  })).filter(p => p.score > 0);
  const named = snap.targets.filter(t => t.named && !t.stale).map(t => t.person.id);
  return withEveryTap(withNamed(pickTopFor(rated, stale), rated, named), rated);
}

/**
 * A target the goal names is the goal: its best path always leads, even when the per-introducer
 * limit (2 each) spent every slot on others (live, Dec 6: Kenny → Ricky reached two of John Hu's
 * staff, and the path to John Hu himself was cut).
 */
export function withNamed(top: Path[], rated: Path[], named: string[]): Path[] {
  const lead: Path[] = [];
  for (const d of named) {
    if (top.some(p => p.nodes.at(-1) === d)) continue;
    const best = rated.filter(p => p.nodes.at(-1) === d).sort((a, b) => b.score - a.score)[0];
    if (best) lead.push(best);
  }
  return lead.length ? [...lead, ...top].slice(0, Math.max(TOP, lead.length)) : top;
}

// The first person you go through: B, or the target itself on a direct path.
export const viaOf = (p: Path) => (p.kind === "known" ? p.nodes.at(-1)! : p.nodes[1]);

/**
 * Everyone you tapped keeps their best path, even when it ranks below the top: you named them, so
 * the results answer for them. Their extra paths go after the top, best first.
 */
export function withEveryTap(top: Path[], rated: Path[]): Path[] {
  const have = new Set(top.map(viaOf));
  const extra: Path[] = [];
  for (const p of [...rated].sort((a, b) => b.score - a.score)) {
    const via = viaOf(p);
    if (have.has(via)) continue;
    have.add(via);
    extra.push(p);
  }
  return [...top, ...extra];
}

function pickTopFor(rated: Path[], stale: Set<string>): Path[] {
  if (!stale.size) return pickTop(rated, TOP);
  // Every path to a stale target ranks below every path to one that still fits, whatever its score.
  const isStale = (p: Path) => stale.has(p.nodes.at(-1)!);
  const ordered = [...pickTop(rated.filter(p => !isStale(p)), TOP), ...pickTop(rated.filter(isStale), TOP)];
  const perB = new Map<string, number>();
  return ordered.filter(p => {
    const B = p.kind === "known" ? null : p.nodes[1];
    if (!B) return true;
    perB.set(B, (perB.get(B) ?? 0) + 1);
    return perB.get(B)! <= 2;     // pickTop's variety rule, across both groups
  }).slice(0, TOP);
}

// ---- Refit (D47): fit was scored in step 3, before hooks existed. A target whose own latest post
// says they left the org, stopped serving the segment or changed role is marked stale (kept, never
// deleted). One fast call for every target with hooks; a verdict is remembered per run by the
// target's inputs and hooks, so a rerun with the same hooks sends nothing.

const KINDS: TargetStale["kind"][] = ["left_org", "stopped_segment", "role_changed", "other"];
const verdicts = new WeakMap<RunHandle, Map<string, TargetStale | null>>();

const refitKey = (t: RefitTarget) => createHash("sha1").update(JSON.stringify(t)).digest("hex");

/** The target's own words: their hooks, and quotes from edges whose evidence page is theirs. */
function ownTexts(t: Target, snap: RunSnapshot): { text: string; url: string }[] {
  const p = snap.people[t.person.id] ?? t.person;
  const slug = p.name.toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean);
  const own = (url: string) => { const u = url.toLowerCase(); return slug.length >= 2 && u.includes(slug[0]) && u.includes(slug[slug.length - 1]); };
  const hooks = (snap.hooks[p.id] ?? []).map(h => ({ text: h.hook, url: h.url }));
  const quotes = snap.edges.filter(e => (e.from === p.id || e.to === p.id) && own(e.evidenceUrl)).map(e => ({ text: e.evidenceQuote, url: e.evidenceUrl }));
  return [...hooks, ...quotes];
}

export function refitInput(t: Target, snap: RunSnapshot): RefitTarget | null {
  const hooks = snap.hooks[t.person.id];
  if (!hooks?.length) return null;
  const p = snap.people[t.person.id] ?? t.person;
  return { id: p.id, name: p.name, org: p.org ?? null, headline: p.headline ?? null, fitReason: t.fitReason, hooks };
}

async function refit(ctx: StepCtx) {
  const snap = ctx.snap;
  let memo = verdicts.get(ctx.run);
  if (!memo) { memo = new Map(); verdicts.set(ctx.run, memo); }
  const inputs = snap.targets.map(t => ({ t, input: refitInput(t, snap) })).filter((x): x is { t: Target; input: RefitTarget } => !!x.input);
  const keyed = inputs.map(x => ({ ...x, key: refitKey(x.input) }));
  const ask = keyed.filter(x => !memo.has(x.key));
  if (ask.length) {
    const out = await soft(() => llm({
      tier: "fast", tag: "refit", temperature: 0, signal: anySignal(ctx.signal, timeoutSignal(REFIT_MS)), schema: refitPrompt.schema,
      prompt: refitPrompt.build({ intent: snap.normalized?.goal.intent ?? snap.goal, mustHave: snap.spec?.mustHave ?? [], targets: ask.map(x => x.input) }),
    }, ctx.run), null);
    for (const x of ask) {
      const c = out?.checks.find(c => c.id === x.input.id);
      if (c) memo.set(x.key, staleFrom(c, x.input));
    }
  }
  // Code backstop: the target's own words saying they left beat a model "still fits" (or no answer).
  for (const x of keyed) {
    if (memo.get(x.key)) continue;
    const d = departureIn(x.input.org, ownTexts(x.t, snap));
    if (d) memo.set(x.key, { reason: d.reason, kind: "left_org", hookUrl: d.url });
  }
  const flagged: string[] = [];
  for (const { t, key } of keyed) {
    if (!memo.has(key)) continue;
    const s = memo.get(key)!;
    if (s) { t.stale = s; flagged.push(`${t.person.name} (${s.reason})`); }
    else delete t.stale;
  }
  if (flagged.length) ctx.progress(`Checked targets against their latest posts: ${flagged.join("; ")} may no longer fit`);
}

/** A verdict as code keeps it: stale only on an explicit "no", tied to one of the target's own hooks. */
export function staleFrom(c: { stillFits: boolean; reason: string; kind?: string | null; hookUrl?: string | null }, t: RefitTarget): TargetStale | null {
  if (c.stillFits) return null;
  const hook = t.hooks.find(h => canonicalUrl(h.url) === canonicalUrl(c.hookUrl ?? "")) ?? t.hooks[0];
  return { reason: c.reason.trim() || "their latest post contradicts the fit", kind: KINDS.find(k => k === c.kind) ?? "other", hookUrl: hook.url };
}

export function peopleOn(paths: Path[], people: Record<string, Person>): Record<string, Person> {
  const out: Record<string, Person> = {};
  for (const p of paths) for (const id of p.nodes) if (people[id]) out[id] = people[id];
  return out;
}

// Each why is linted (D38): internal vocabulary (jargonIn) or a link told backwards (whyInverted,
// round three) gets one regeneration for those paths with the problem named; still failing, the
// path keeps the template, which is direction-safe. A debug event says what happened.
async function explain(ctx: StepCtx, paths: Path[]): Promise<Map<string, string>> {
  const input = new Map(paths.map(p => [p.id, whyInput(p, ctx.snap)]));
  const call = (prompt: string) => soft(() => llm({ tier: "strong", tag: "why", signal: ctx.signal, schema: whyPrompt.schema, prompt }, ctx.run), null);
  const why = new Map<string, string>();
  const problems = new Map<string, string>();
  const take = (out: WhyOut | null, want: Set<string>) => {
    for (const w of out?.why ?? []) {
      const text = w.text.trim();
      const p = input.get(w.pathId);
      if (!p || !want.has(w.pathId) || why.has(w.pathId)) continue;
      if (!text || text.split(/\s+/).length > WHY_WORDS + 5) continue;
      const problem = whyProblem(text, p);
      if (problem) problems.set(w.pathId, problem);
      else { why.set(w.pathId, text); problems.delete(w.pathId); }
    }
  };
  take(await call(whyPrompt.build([...input.values()])), new Set(input.keys()));
  const was = new Map(problems);
  if (!was.size) return why;
  const fix = [...was].map(([id, problem]) => `${id}: ${problem}`).join("\n");
  take(await call(`${whyPrompt.build([...was.keys()].map(id => input.get(id)!))}\nYour last text broke these rules; rewrite each of these paths and fix it:\n${fix}`), new Set(was.keys()));
  for (const [id, problem] of was) {
    ctx.run.emit({ type: "debug", kind: "messages", detail: { tag: "why.lint", cache: false,
      note: why.has(id) ? `${id} why fixed on regeneration (was: ${problem})` : `${id} why kept the template: ${problems.get(id) ?? problem}` } });
  }
  return why;
}

/** What's wrong with a why, in words for the regeneration prompt, or null. */
export function whyProblem(text: string, p: WhyPath): string | null {
  // Internal vocabulary ("per the org evidence", seen live).
  const jargon = jargonIn(text);
  if (jargon) return `internal word "${jargon}"; use plain words`;
  const links = orientLinks(p);
  const bad = whyInverted(text, links);
  if (bad) return `"${bad}" states a link backwards; tell it as: ${links.map(l => `"${l.says}"`).join(", ")}`;
  const pronoun = whyPronoun(text, p);
  if (pronoun) return pronoun;
  return null;
}

const weakOrg = (p: Path, snap: RunSnapshot) =>
  weakOrgPath(p, snap.people, snap.targets.find(t => t.person.id === p.nodes.at(-1))?.sourceUrl);

// weakOrg (D46): a company path through a university or very large org, so the text can say
// "both at University of Toronto" rather than imply they work together.
export function whyInput(p: Path, snap: RunSnapshot): WhyPath & { weakOrg?: true } {
  const node = (id: string) => {
    const x = id === "a" ? snap.people.a : snap.people[id];
    return { name: id === "a" ? "You" : x?.name ?? id, role: x?.headline ?? null, org: x?.org ?? null };
  };
  return {
    pathId: p.id, kind: p.kind,
    nodes: p.nodes.map(node),
    edges: p.edges.map(e => ({
      between: [node(e.from).name, node(e.to).name] as [string, string], relation: e.relation,
      verb: RELATION_VERB[e.relation] ?? RELATION_VERB.other, quote: e.evidenceQuote,
    })),
    orgEvidence: p.orgEvidence?.quote ?? null,
    sharedContext: snap.parsedNotes[p.nodes[1]]?.sharedContext ?? null,
    ...(p.weakest.label ? { weakest: p.weakest.label } : {}),
    ...(weakOrg(p, snap) ? { weakOrg: true as const } : {}),
    stale: snap.targets.find(t => t.person.id === p.nodes.at(-1))?.stale,
  };
}

const first = (p?: Person) => p?.name.split(/\s+/)[0] ?? "They";

// "{B} {relation phrase A–B} and {relation phrase B–D} {D}." (05 § Step 6), built only from
// the tap, the shared context and the strongest evidence.
export function templateWhy(p: Path, snap: RunSnapshot): string {
  const B = snap.people[p.nodes[1]], D = snap.people[p.nodes.at(-1)!];
  const know = snap.knows[p.nodes[1]];
  const shared = snap.parsedNotes[p.nodes[1]]?.sharedContext;
  const how = shared ? `(${shared})` : know?.closeness === 3 ? "well" : "a bit";
  if (p.kind === "known") return `You already know ${D?.name ?? "them"} ${how}.`;
  const ab = `You know ${first(B)} ${how}`;
  if (p.kind === "chain") return `${ab}; ${hopTemplate(p, 1, snap)}; ${hopTemplate(p, 2, snap)}.`;
  if (p.kind === "company" && weakOrg(p, snap)) return `${ab}, and ${first(B)} and ${first(D)} are both at ${D?.org ?? B?.org ?? "the same org"}, though maybe not on the same team.`;
  if (p.kind === "company") return `${ab}, and ${first(B)} works at ${D?.org ?? B?.org ?? "the same org"} with ${first(D)}.`;
  const best = [...linkEdges(p)].sort((x, y) => y.confidence - x.confidence)[0];
  if (!best) return `${ab}, and ${first(B)} is publicly linked to ${first(D)}.`;
  return `${ab}, and ${first(B)} and ${first(D)}: ${RELATION_PHRASE[best.relation]} (${domainOf(best.evidenceUrl)}).`;
}

// One hop of a chain (D50) for the template why: "Nikolai and Priya: co-authored (arxiv.org)", or
// "Priya works at Shopify with Lorinda" for the shared-org hop. Direction-safe like the rest.
function hopTemplate(p: Path, i: number, snap: RunSnapshot): string {
  const X = snap.people[p.nodes[i]], Y = snap.people[p.nodes[i + 1]];
  if (p.orgLink === i) {
    const org = Y?.org ?? X?.org ?? "the same org";
    return weakOrg(p, snap) ? `${first(X)} and ${first(Y)} are both at ${org}` : `${first(X)} works at ${org} with ${first(Y)}`;
  }
  const best = [...hopEdges(p, i)].sort((x, y) => y.confidence - x.confidence)[0];
  return best ? `${first(X)} and ${first(Y)}: ${RELATION_PHRASE[best.relation]} (${domainOf(best.evidenceUrl)})` : `${first(X)} is publicly linked to ${first(Y)}`;
}
