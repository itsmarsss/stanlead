// Paths from taps (dev/docs/05-pipeline.md § Graph, D21, D26). Pure: no network or database.
// The graph is undirected; paths only go through people the user tapped, and are at most
// one hop (A → B → D) or a known target (A → D).
import { normName, normOrg } from "./people";
import type { Edge, Know, Path, Person, RunSnapshot, RunStats } from "./types";

export type Graph = { people: Record<string, Person>; adj: Map<string, Map<string, Edge[]>> };
export type PathKind = Path["kind"];

export function buildGraph(people: Record<string, Person>, edges: Edge[]): Graph {
  const adj = new Map<string, Map<string, Edge[]>>();
  const link = (x: string, y: string, e: Edge) => {
    const row = adj.get(x) ?? new Map<string, Edge[]>();
    adj.set(x, row);
    const list = row.get(y) ?? [];
    if (!list.some(o => o.id === e.id)) list.push(e);
    row.set(y, list);
  };
  for (const e of edges) {
    if (e.from === e.to) continue;
    link(e.from, e.to, e);
    link(e.to, e.from, e);
  }
  return { people, adj };
}

export const edgesBetween = (g: Graph, a: string, b: string): Edge[] => g.adj.get(a)?.get(b) ?? [];

const sameOrg = (b?: Person, d?: Person) => !!b?.org && !!d?.org && normOrg(b.org) === normOrg(d.org);

export function findPaths(g: Graph, A: string, Ds: string[], knows: Record<string, Know>): Path[] {
  const paths: Path[] = [];
  const tapped = Object.keys(knows);
  for (const D of new Set(Ds)) {
    if (!g.people[D]) continue;
    if (knows[D]) paths.push(makePath(g, "known", [A, D]));          // A knows D already
    for (const B of tapped) {
      if (B === D || B === A || !g.people[B]) continue;
      if (edgesBetween(g, B, D).length) paths.push(makePath(g, "direct", [A, B, D]));
      else if (sameOrg(g.people[B], g.people[D]) && g.people[B].orgEvidence)
        paths.push(makePath(g, "company", [A, B, D]));                 // B–D link = shared org
    }
  }
  return dedupe(paths);
}

export const pathId = (nodes: string[]) => `p_${nodes.slice(1).join("_")}`;

// The scoring fields are left empty here; lib/score.ts ratePath() fills them.
export function makePath(g: Graph, kind: PathKind, nodes: string[]): Path {
  const [A, B, D] = nodes.length === 2 ? [nodes[0], undefined, nodes[1]] : nodes;
  const main = kind === "known" ? edgesBetween(g, A, D) : kind === "direct" ? edgesBetween(g, B!, D) : [];
  const receipts = B ? edgesBetween(g, A, B) : [];     // public A–B edges back up the first link
  return {
    id: pathId(nodes), kind, nodes: [...nodes],
    edges: [...main, ...receipts],
    orgEvidence: kind === "company" ? g.people[B!]?.orgEvidence : undefined,
    fit: 0, linkStrengths: [], score: 0,
    weakest: { index: 0, label: "" }, flags: [], why: "",
  };
}

const KIND_RANK: Record<PathKind, number> = { known: 0, direct: 1, company: 2 };

// Same nodes = same path; keep the better kind (known > direct > company).
export function dedupe(paths: Path[]): Path[] {
  const best = new Map<string, Path>();
  for (const p of paths) {
    const k = p.nodes.join(">");
    const prev = best.get(k);
    if (!prev || KIND_RANK[p.kind] < KIND_RANK[prev.kind]) best.set(k, p);
  }
  return [...best.values()];
}

const pairKey = (x: string, y: string) => (x < y ? `${x}\u0000${y}` : `${y}\u0000${x}`);

/**
 * The honesty counter's three counts, computed from the snapshot (05 § Stats and research.done),
 * so duplicates and merges can't inflate them:
 * - edgesVerified: distinct (unordered pair, relation, evidence url) over quote-checked edges
 *   (page or snippet); two quotes for one link on one page are one link. Imported / screenshot
 *   edges are A's own data, not verified, so they don't count.
 * - edgesRejected: distinct (from, candidate name, url) in snap.rejected.
 * - people: distinct people in any target's orbit (either ring), not A and not a target.
 */
export function exactCounts(snap: Pick<RunSnapshot, "edges" | "rejected" | "near" | "targets">): Pick<RunStats, "edgesVerified" | "edgesRejected" | "people"> {
  const verified = new Set(snap.edges
    .filter(e => e.from !== e.to && (e.evidenceVia === "page" || e.evidenceVia === "snippet"))
    .map(e => `${pairKey(e.from, e.to)}\u0000${e.relation}\u0000${e.evidenceUrl}`));
  const rejected = new Set(snap.rejected.map(r => [r.from, normName(r.to) || r.to.trim().toLowerCase(), r.url].join("\u0000")));
  const skip = new Set(["a", ...snap.targets.map(t => t.person.id)]);
  const people = new Set(Object.values(snap.near).flat().map(n => n.personId).filter(id => !skip.has(id)));
  return { edgesVerified: verified.size, edgesRejected: rejected.size, people: people.size };
}
