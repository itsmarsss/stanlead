// The orbit screen's two views of one graph (06 § Orbit view). Pure: no DOM, no React.
// - peopleRows: everyone found around any target, once each, for the "who's around them" list.
// - seenRows: unverified names (D60), listed after everyone else, never drawn.
// - pathGraph: only you, the people you said you know, and the targets each one reaches.
import { normName, sameOrg } from "../people";
import type { Edge, Know, Near, Path, Person, Ring, Seen, Target } from "../types";
import { domainOf, edgesBetween } from "./labels";

export type PersonRow = {
  id: string;
  ring: Ring | "found";  // the closest ring they're on for any target: linked beats org; "found"
                         // is anyone else the research turned up (near no target yet)
  dIds: string[];        // the targets they're near, in target order (empty when "found")
  suggested: boolean;    // "we think you know them", not dismissed
  known: boolean;
};

type Sug = Record<string, { dId: string; edgeId: string }[]>;

// Suggested first (the likeliest taps), then linked, then org, then everyone else the research
// found (passed as `people`, minus you and the targets); within each, people near more targets
// first, then the order they were found.
export function peopleRows(
  targets: Target[], near: Record<string, Near[]>, suggested: Sug,
  dismissed: Record<string, true>, knows: Record<string, Know>, onlyD?: string,
  people: Record<string, unknown> = {},
): PersonRow[] {
  const targetIds = new Set(targets.map(t => t.person.id));
  const rows = new Map<string, PersonRow & { seen: number }>();
  let seen = 0;
  const add = (id: string, dId: string | undefined, ring: PersonRow["ring"]) => {
    if (targetIds.has(id) || id === "a") return;
    const r = rows.get(id) ?? { id, ring, dIds: [], suggested: false, known: false, seen: seen++ };
    if (ring === "linked" || (ring === "org" && r.ring === "found")) r.ring = ring;
    if (dId && !r.dIds.includes(dId)) r.dIds.push(dId);
    rows.set(id, r);
  };
  for (const t of targets) for (const n of near[t.person.id] ?? []) add(n.personId, t.person.id, n.ring);
  for (const [id, list] of Object.entries(suggested))
    for (const sg of list) if (targetIds.has(sg.dId)) add(id, sg.dId, "linked");
  for (const id of Object.keys(people)) add(id, undefined, "found");
  const order = targets.map(t => t.person.id);
  const out = [...rows.values()].map(r => ({
    ...r, dIds: [...r.dIds].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
    suggested: !!suggested[r.id]?.length && !dismissed[r.id], known: !!knows[r.id],
  }));
  const rank = (r: PersonRow) => (r.suggested ? 0 : r.ring === "linked" ? 1 : r.ring === "org" ? 2 : 3);
  return out
    .filter(r => !onlyD || r.dIds.includes(onlyD))
    .sort((a, b) => rank(a) - rank(b) || b.dIds.length - a.dIds.length || a.seen - b.seen)
    .map(({ seen: _s, ...r }) => r);
}

export type SeenRow = Seen & { dId: string; host: string };

/**
 * D60: names read on a page about a target's org that failed only the org check (or the per-page
 * cap). Listed last, once each, labelled unverified; never in peopleRows, pathGraph or a path.
 * Anyone the index already holds (a later page or a tap verified them) is left out.
 */
export function seenRows(targets: Target[], seen: Record<string, Seen[]>, people: Record<string, Pick<Person, "name" | "aliases">>, onlyD?: string): SeenRow[] {
  const have = new Set(Object.values(people).flatMap(p => [p.name, ...p.aliases]).map(normName));
  const out: SeenRow[] = [];
  for (const t of targets) {
    if (onlyD && t.person.id !== onlyD) continue;
    for (const s of seen[t.person.id] ?? []) {
      const key = normName(s.name);
      if (!key || have.has(key)) continue;
      have.add(key);
      out.push({ ...s, dId: t.person.id, host: domainOf(s.url) ?? s.url });
    }
  }
  return out;
}

// sure: the targets this person reaches through a verified link (an Edge, or the "linked" ring),
// drawn solid; the rest of dIds (same company only, the "org" ring or a company path) are dashed.
export type GraphNode = { id: string; dIds: string[]; sure: string[] };
export type PathGraph = {
  known: GraphNode[];        // tapped people (not targets), each with the targets they reach
  direct: string[];          // targets you said you know yourself
  reached: string[];         // targets with at least one way in, in target order
};

// A tapped person reaches a target when they're in its orbit, a verified edge joins them, or a
// ranked path goes through them to it (a company path can exist with no orbit entry: seen live,
// You → Ricky → John Hu ranked first but not drawn). Paths only go through people you tapped
// (rule 2), so nothing else is drawn.
export function pathGraph(
  targets: Target[], near: Record<string, Near[]>, edges: Record<string, Edge>, knows: Record<string, Know>,
  paths: Path[] = [], people: Record<string, Person> = {},
): PathGraph {
  const order = targets.map(t => t.person.id);
  const targetIds = new Set(order);
  const viaPath = (id: string, d: string) => paths.some(p => p.kind !== "known" && p.nodes[1] === id && p.nodes.at(-1) === d);
  // Same company on the full person records (a target's own copy can lack the org: seen live,
  // John Hu at Stan with Ricky Patel tapped, no line until ranking). Potential only: dashed.
  const orgOf = (id: string, t?: Target) => people[id]?.org ?? t?.person.org;
  const colleague = (id: string, d: string) => sameOrg(orgOf(id), orgOf(d, targets.find(t => t.person.id === d)));
  const known = Object.keys(knows).filter(id => !targetIds.has(id)).map(id => {
    const dIds = order.filter(d => (near[d] ?? []).some(n => n.personId === id) || edgesBetween(edges, id, d).length > 0 || viaPath(id, d) || colleague(id, d));
    const sure = dIds.filter(d => edgesBetween(edges, id, d).length > 0 || (near[d] ?? []).some(n => n.personId === id && n.ring === "linked"));
    return { id, dIds, sure };
  });
  const direct = order.filter(d => knows[d]);
  const reached = order.filter(d => direct.includes(d) || known.some(k => k.dIds.includes(d)));
  return { known, direct, reached };
}

// ---- Results: which paths to show ----
// The first person a path goes through: B, or the target itself on a direct path.
const viaOf = (p: Path) => (p.kind === "known" ? p.nodes.at(-1)! : p.nodes[1]);

/**
 * The best 3, plus the best path through anyone you tapped who isn't in them, so a person you
 * named is always answered for. The server ranks them (best first, tapped extras after the top).
 */
export function shownPaths(paths: Path[], top = 3): Path[] {
  const out = paths.slice(0, top);
  const have = new Set(out.map(viaOf));
  for (const p of paths.slice(top)) {
    if (have.has(viaOf(p))) continue;
    have.add(viaOf(p));
    out.push(p);
  }
  return out;
}
