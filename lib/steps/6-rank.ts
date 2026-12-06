// Step 6 · Rank (dev/docs/05-pipeline.md § Step 6, § Graph, § Scoring, D22, D26, #15).
// Late merges, then paths through tapped people only, scored, the top 5 kept with variety, a
// one-line reason each (template when the model fails), and path.ranked with only their people.
import { buildGraph, findPaths } from "../graph";
import { llm } from "../llm";
import { applyMerge, indexFor } from "../people";
import { orientLinks, RELATION_VERB, whyPrompt, type WhyOut, type WhyPath } from "../prompts/why";
import { jargonIn, whyInverted } from "../messages.lint";
import { linkEdges, pickTop, ratePath, RELATION_PHRASE, weakOrgPath } from "../score";
import { domainOf } from "../search";
import type { Path, Person, RunSnapshot } from "../types";
import { soft } from "./shared";
import type { Step, StepCtx } from "./types";

const TOP = 5;
const WHY_WORDS = 40;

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
  const fit = new Map(snap.targets.map(t => [t.person.id, t.fit]));
  const source = new Map(snap.targets.map(t => [t.person.id, t.sourceUrl]));
  const raw = findPaths(g, "a", snap.targets.map(t => t.person.id), snap.knows);
  const rated = raw.map(p => ratePath(p, {
    fit: fit.get(p.nodes.at(-1)!) ?? 0, people: snap.people, knows: snap.knows, notes: snap.parsedNotes,
    dSourceUrl: source.get(p.nodes.at(-1)!),
  }));
  return pickTop(rated.filter(p => p.score > 0), TOP);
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
  if (p.kind === "company" && weakOrg(p, snap)) return `${ab}, and ${first(B)} and ${first(D)} are both at ${D?.org ?? B?.org ?? "the same org"}, though maybe not on the same team.`;
  if (p.kind === "company") return `${ab}, and ${first(B)} works at ${D?.org ?? B?.org ?? "the same org"} with ${first(D)}.`;
  const best = [...linkEdges(p)].sort((x, y) => y.confidence - x.confidence)[0];
  if (!best) return `${ab}, and ${first(B)} is publicly linked to ${first(D)}.`;
  return `${ab}, and ${first(B)} and ${first(D)}: ${RELATION_PHRASE[best.relation]} (${domainOf(best.evidenceUrl)}).`;
}
