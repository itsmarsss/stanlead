// Path scoring (dev/docs/05-pipeline.md § Scoring, § Step 6 weakest-link labels, D22).
// Pure: no network or database. The worked example in 05 is the unit test.
import type { Edge, Know, ParsedNote, Path, Person, Relation } from "./types";

export const RELATION_WEIGHT: Record<Relation, number> = {
  cofounded: .95, coauthored: .9, mentored: .85,
  worked_with: .8, collaborated: .8, invested_in: .8, hosted: .8, guest_of: .8,
  same_team: .75, sponsored: .7, other: .5,
};

export function recency(date: string | "unknown", now = new Date()): number {
  if (date === "unknown") return 1;
  const t = new Date(date).getTime();
  if (Number.isNaN(t)) return 1;
  const yrs = (now.getTime() - t) / 3.156e10;
  return yrs <= 3 ? 1 : yrs <= 6 ? .8 : .6;
}

export const edgeConfidence = (rel: Relation, date: string | "unknown", now = new Date()) =>
  RELATION_WEIGHT[rel] * recency(date, now);

export const publicStrength = (edges: Edge[]) =>
  Math.min(.95, 1 - edges.reduce((acc, e) => acc * (1 - e.confidence), 1));

export const COMPANY_LINK = .35;

export const closenessStrength = (c: 1 | 2 | 3) => ({ 3: 1, 2: .7, 1: .45 } as const)[c];

export const finalCloseness = (k: Know, n?: ParsedNote) =>
  Math.max(1, Math.min(3, k.closeness + (n?.closenessAdjust ?? 0))) as 1 | 2 | 3;

export function scorePath(fit: number, s: number[], hesitant: boolean) {
  return fit * Math.min(...s) * (hesitant ? .5 : 1);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// Ties: higher sum of link strengths, then fewer nodes. Variety: ≤ 2 per D and ≤ 2 per B.
export function pickTop(paths: Path[], n = 5): Path[] {
  const sorted = [...paths].sort((a, b) =>
    b.score - a.score || sum(b.linkStrengths) - sum(a.linkStrengths) || a.nodes.length - b.nodes.length);
  const perD = new Map<string, number>(), perB = new Map<string, number>();
  const out: Path[] = [];
  for (const p of sorted) {
    const D = p.nodes.at(-1)!, B = p.kind === "known" ? null : p.nodes[1];
    if ((perD.get(D) ?? 0) >= 2 || (B && (perB.get(B) ?? 0) >= 2)) continue;
    out.push(p);
    perD.set(D, (perD.get(D) ?? 0) + 1);
    if (B) perB.set(B, (perB.get(B) ?? 0) + 1);
    if (out.length === n) break;
  }
  return out;
}

// Edges that join B and D (a path's edges also carry A–B receipts, which don't count here).
export const linkEdges = (path: Path) => {
  const [x, y] = path.nodes.slice(-2);
  return path.edges.filter(e => (e.from === x && e.to === y) || (e.from === y && e.to === x));
};

export const RELATION_PHRASE: Record<Relation, string> = {
  cofounded: "co-founded together", worked_with: "worked together", same_team: "on the same team",
  hosted: "hosted them", guest_of: "guest appearance", coauthored: "co-authored",
  sponsored: "sponsored collab", collaborated: "collaborated", invested_in: "investor",
  mentored: "mentorship", other: "linked publicly",
};

const firstName = (p?: Person) => p?.name.split(/\s+/)[0] ?? "Someone";
const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

// The label for the weakest link (05 § Step 6). Uses path.linkStrengths, so rate the path first.
export function weakestLabel(path: Path, people: Record<string, Person>, knows: Record<string, Know>): string {
  const s = path.linkStrengths;
  const index = s.length ? s.indexOf(Math.min(...s)) : 0;
  const [, first] = path.nodes;
  if (index === 0) {
    const how = knows[first]?.closeness === 3 ? "well" : "a bit";
    return `You → ${firstName(people[first])}: you know them ${how}`;
  }
  const [, B, D] = path.nodes;
  if (path.kind === "company") return `${firstName(people[B])} works at ${people[D]?.org ?? people[B]?.org ?? "the same org"}`;
  const best = [...linkEdges(path)].sort((a, b) => b.confidence - a.confidence)[0];
  if (!best) return `${firstName(people[B])} → ${firstName(people[D])}`;
  if (best.evidenceVia === "screenshot") return `${firstName(people[B])} → ${firstName(people[D])}: mutual connection (your screenshot)`;   // D29
  return `${firstName(people[B])} → ${firstName(people[D])}: ${RELATION_PHRASE[best.relation]} (${domainOf(best.evidenceUrl)})`;
}

export type RateCtx = {
  fit: number;                                // fit(D), from the target
  people: Record<string, Person>;
  knows: Record<string, Know>;
  notes?: Record<string, ParsedNote>;
};

// Fills linkStrengths, score, weakest and flags. A path whose first hop isn't tapped scores 0.
export function ratePath(path: Path, ctx: RateCtx): Path {
  const first = path.nodes[1];
  const know = ctx.knows[first];
  const note = ctx.notes?.[first];
  const a = know ? closenessStrength(finalCloseness(know, note)) : 0;
  const linkStrengths = path.kind === "known" ? [a]
    : path.kind === "company" ? [a, COMPANY_LINK]
    : [a, publicStrength(linkEdges(path))];
  const hesitant = note?.willingToAsk === false;
  const flags: Path["flags"] = [];
  if (hesitant) flags.push("unsure");
  if (note?.lastContact === "years_ago") flags.push("dormant");     // a badge only (D22)
  const rated = { ...path, fit: ctx.fit, linkStrengths, score: scorePath(ctx.fit, linkStrengths, hesitant), flags };
  const index = linkStrengths.indexOf(Math.min(...linkStrengths));
  return { ...rated, weakest: { index, label: weakestLabel(rated, ctx.people, ctx.knows) } };
}
