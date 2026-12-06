// Paths from taps (dev/docs/05-pipeline.md § Graph, D21, D26). Pure: no network or database.
// The graph is undirected; paths only go through people the user tapped, and are a known target
// (A → D), one hop (A → B → D) or, since D50, a chain (A → B → C → D) whose B–C and C–D links are
// each a verified edge or a checked shared org, at least one of them an edge.
import { normName, normOrg } from "./people";
import type { Edge, Know, Path, Person, Relation, RunSnapshot, RunStats } from "./types";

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
  // One record per link (edgeKey), so a duplicate can't show up twice as a receipt.
  for (const e of dedupeEdges(edges)) {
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
  const targets = new Set(Ds);
  for (const D of targets) {
    if (!g.people[D]) continue;
    if (knows[D]) paths.push(makePath(g, "known", [A, D]));          // A knows D already
    for (const B of tapped) {
      if (B === D || B === A || !g.people[B]) continue;
      if (edgesBetween(g, B, D).length) paths.push(makePath(g, "direct", [A, B, D]));
      else {
        if (sameOrg(g.people[B], g.people[D]) && g.people[B].orgEvidence)
          paths.push(makePath(g, "company", [A, B, D]));               // B–D link = shared org
        paths.push(...chains(g, A, B, D, knows, targets));
      }
    }
  }
  return dedupe(paths);
}

// An org link between two people: both orgs match and both are backed by checked org evidence.
const orgTie = (x?: Person, y?: Person) => sameOrg(x, y) && !!x?.orgEvidence && !!y?.orgEvidence;

/**
 * A → B → C → D (D50): B tapped (rule 2), C not A, B, D, another target or someone A tapped (then
 * A → C → D is the honest path), and B–C, C–D each a verified edge or a checked shared org, at
 * least one an edge (two org hops would mean all three share D's org: B's company path already).
 * Not built when B and D are linked directly: the one-hop path is always shorter and stronger.
 */
export function chains(g: Graph, A: string, B: string, D: string, knows: Record<string, Know>, targets: Set<string>): Path[] {
  const out: Path[] = [];
  const pb = g.people[B], pd = g.people[D];
  const cs = new Set([...(g.adj.get(B)?.keys() ?? []), ...(g.adj.get(D)?.keys() ?? [])]);
  for (const C of cs) {
    if (C === A || C === B || C === D || targets.has(C) || knows[C] || !g.people[C]) continue;
    const pc = g.people[C];
    const bc = edgesBetween(g, B, C).length > 0, cd = edgesBetween(g, C, D).length > 0;
    const bcOrg = !bc && orgTie(pb, pc), cdOrg = !cd && sameOrg(pc, pd) && !!pc.orgEvidence;
    if (!(bc || bcOrg) || !(cd || cdOrg) || (bcOrg && cdOrg)) continue;
    out.push(makePath(g, "chain", [A, B, C, D], bcOrg ? 1 : cdOrg ? 2 : undefined));
  }
  return out;
}

export const pathId = (nodes: string[]) => `p_${nodes.slice(1).join("_")}`;

// The scoring fields are left empty here; lib/score.ts ratePath() fills them.
export function makePath(g: Graph, kind: PathKind, nodes: string[], orgLink?: 1 | 2): Path {
  if (kind === "chain") {
    const [A, B, C, D] = nodes;
    const ev = orgLink ? g.people[nodes[orgLink]]?.orgEvidence : undefined;
    return {
      id: pathId(nodes), kind, nodes: [...nodes],
      edges: [...edgesBetween(g, B, C), ...edgesBetween(g, C, D), ...edgesBetween(g, A, B)],
      ...(ev ? { orgEvidence: ev, orgLink } : {}),
      fit: 0, linkStrengths: [], score: 0,
      weakest: { index: 0, label: "" }, flags: [], why: "",
    };
  }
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

const KIND_RANK: Record<PathKind, number> = { known: 0, direct: 1, company: 2, chain: 3 };

// Same nodes = same path; keep the better kind (known > direct > company > chain).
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

// Relations that are one link seen from either end: guest_of(A→B) is hosted(B→A). The pair is
// unordered in every key, so the canonical relation is enough to make the two one edge.
export const INVERSE: Partial<Record<Relation, Relation>> = { guest_of: "hosted" };
export const canonicalRelation = (r: Relation): Relation => INVERSE[r] ?? r;

/** The edge as stored once: an inverse relation turned around (guest_of A→B becomes hosted B→A). */
export function canonicalEdge<E extends Pick<Edge, "from" | "to" | "relation">>(e: E): E {
  const r = INVERSE[e.relation];
  return r ? { ...e, from: e.to, to: e.from, relation: r } : e;
}

/**
 * The evidence url as one page: lib/search.ts canonicalUrl (https, no utm_ / ref / fbclid, no
 * trailing slash), plus a lowercase host without "www." (live, Dec 6: one LinkedIn quote stored
 * under linkedin.com and www.linkedin.com). Kept here so the graph stays pure.
 */
export function edgeUrlKey(u: string): string {
  let x: URL;
  try { x = new URL(u.trim()); } catch { return u.trim(); }
  if (x.protocol !== "http:" && x.protocol !== "https:") return u.trim();
  for (const k of [...x.searchParams.keys()]) {
    if (/^utm_/i.test(k) || k === "ref" || k === "fbclid") x.searchParams.delete(k);
  }
  const qs = x.searchParams.toString();
  return `https://${x.host.toLowerCase().replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}${qs ? "?" + qs : ""}`;
}

const quoteKey = (q: string) => q.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * One link from one page (05 § People index → Edge dedupe): the unordered pair, the canonical
 * relation, the evidence url (edgeUrlKey) and, unless `quote` is false, the normalised quote.
 */
export function edgeKey(e: Pick<Edge, "from" | "to" | "relation" | "evidenceUrl" | "evidenceQuote">, quote = true): string {
  const k = `${pairKey(e.from, e.to)}\u0000${canonicalRelation(e.relation)}\u0000${edgeUrlKey(e.evidenceUrl)}`;
  return quote ? `${k}\u0000${quoteKey(e.evidenceQuote)}` : k;
}

/**
 * The same quote for the same pair on another page (05 § People index → Edge dedupe): a podcast
 * syndicated to two hosts (live, Dec 6: vimmi.net/commerce-untold/126-… and
 * commerce-untold.captivate.fm/episode/126-…) is one link. The unordered pair, the canonical
 * relation and the first 120 characters of the normalised quote, whatever the url.
 */
export function mirrorKey(e: Pick<Edge, "from" | "to" | "relation" | "evidenceQuote">): string {
  return `${pairKey(e.from, e.to)}\u0000${canonicalRelation(e.relation)}\u0000${quoteKey(e.evidenceQuote).slice(0, 120)}`;
}

/** The urls an edge's quote was checked on, the evidence url first (alsoAt: mirrors, D43). */
export const edgeUrls = (e: Pick<Edge, "evidenceUrl" | "alsoAt">): string[] => [e.evidenceUrl, ...(e.alsoAt ?? [])];

// `url` recorded on `e` as a mirror, unless it is already one of its urls (by edgeUrlKey).
function withMirror<E extends Pick<Edge, "evidenceUrl" | "alsoAt">>(e: E, urls: string[]): E {
  const have = new Set(edgeUrls(e).map(edgeUrlKey));
  const add = urls.filter(u => !have.has(edgeUrlKey(u)) && have.add(edgeUrlKey(u)));
  return add.length ? { ...e, alsoAt: [...(e.alsoAt ?? []), ...add] } : e;
}

/**
 * Edges with one record per link: per edgeKey the higher-confidence one, in first-seen order;
 * a mirror (same mirrorKey, another url) keeps the first record and adds its url to `alsoAt`.
 */
export function dedupeEdges(edges: Edge[]): Edge[] {
  const best = new Map<string, number>(), mirrors = new Map<string, number>();
  const out: Edge[] = [];
  for (const e of edges) {
    const k = edgeKey(e), m = mirrorKey(e);
    const i = best.get(k) ?? mirrors.get(m);
    if (i === undefined) {
      best.set(k, out.length); mirrors.set(m, out.length); out.push(e);
    } else if (edgeUrlKey(e.evidenceUrl) === edgeUrlKey(out[i].evidenceUrl)) {
      out[i] = e.confidence > out[i].confidence ? withMirror(e, out[i].alsoAt ?? []) : withMirror(out[i], e.alsoAt ?? []);
    } else {
      best.set(k, i);
      out[i] = withMirror(out[i], edgeUrls(e));
    }
  }
  return out;
}

/**
 * The honesty counter's three counts, computed from the snapshot (05 § Stats and research.done),
 * so duplicates and merges can't inflate them:
 * - edgesVerified: distinct (unordered pair, canonical relation, evidence url) over quote-checked
 *   edges (page or snippet); two quotes for one link on one page are one link, and so are
 *   guest_of(A→B) and hosted(B→A), or one page under www. and without. A mirror (the same quote
 *   for the same pair on another host, mirrorKey) is the same link too. Imported / screenshot
 *   edges are A's own data, not verified, so they don't count.
 * - edgesRejected: distinct (from, candidate name, url) in snap.rejected.
 * - people: distinct people in any target's orbit (either ring), not A and not a target.
 */
export function exactCounts(snap: Pick<RunSnapshot, "edges" | "rejected" | "near" | "targets">): Pick<RunStats, "edgesVerified" | "edgesRejected" | "people"> {
  const verified = new Set(dedupeEdges(snap.edges
    .filter(e => e.from !== e.to && (e.evidenceVia === "page" || e.evidenceVia === "snippet")))
    .map(e => edgeKey(e, false)));
  const rejected = new Set(snap.rejected.map(r => [r.from, normName(r.to) || r.to.trim().toLowerCase(), r.url].join("\u0000")));
  const skip = new Set(["a", ...snap.targets.map(t => t.person.id)]);
  const people = new Set(Object.values(snap.near).flat().map(n => n.personId).filter(id => !skip.has(id)));
  return { edgesVerified: verified.size, edgesRejected: rejected.size, people: people.size };
}
