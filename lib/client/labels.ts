// Short display labels shared by the orbit, the popover and the receipts. Pure.
import type { Edge, Person, Relation } from "../types";

export const RELATION_LABEL: Record<Relation, string> = {
  cofounded: "co-founded", worked_with: "worked together", same_team: "same team", hosted: "hosted",
  guest_of: "guest", coauthored: "co-authored", sponsored: "sponsored", collaborated: "collab",
  invested_in: "investor", mentored: "mentored", other: "linked",
};

export const domainOf = (url?: string) => {
  if (!url) return undefined;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return undefined; }
};

export const isLinkedIn = (url: string) => /(^|\.)linkedin\.com$/.test(domainOf(url) ?? "");

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export const firstName = (name?: string) => name?.split(/\s+/)[0] ?? "them";

// Edges joining two people, either direction, strongest first.
export function edgesBetween(edges: Record<string, Edge>, a: string, b: string): Edge[] {
  return Object.values(edges)
    .filter(e => (e.from === a && e.to === b) || (e.from === b && e.to === a))
    .sort((x, y) => y.confidence - x.confidence);
}

// A chip's sub-line: "collab · creatorweek.com" (drawn with a hairline, see Meta) for a linked person, the role for an org
// person, else a handle.
export function chipLabel(p: Person, dId: string, edges: Record<string, Edge>): string {
  const e = edgesBetween(edges, p.id, dId)[0];
  if (e?.evidenceVia === "screenshot") return "mutual · your screenshot";
  if (e?.evidenceVia === "memory") return "you told StanLead";
  if (e?.evidenceVia === "linkedin") return "LinkedIn mutual";   // D54: A's own LinkedIn, labelled as hers
  if (e) return `${RELATION_LABEL[e.relation]} · ${e.evidenceVia === "snippet" ? "LinkedIn" : e.evidenceVia === "import" ? "your LinkedIn" : domainOf(e.evidenceUrl) ?? "source"}`;
  if (p.headline) return p.headline;
  if (p.handles[0]) return p.handles[0];
  return p.org ? `at ${p.org}` : "";
}

// ---- "How well do you know them?": 0 (strangers) to 5 (close friends) ----

export type Level = 0 | 1 | 2 | 3 | 4 | 5;
export const LEVEL_LABEL: Record<Level, string> = {
  0: "Strangers", 1: "Met once", 2: "Acquaintances", 3: "Friendly", 4: "Friends", 5: "Close friends",
};
/** The scale onto the 1-3 closeness the scoring uses: 1-2 slightly, 3 a bit, 4-5 well. */
export const closenessOfLevel = (l: 1 | 2 | 3 | 4 | 5): 1 | 2 | 3 => (l <= 2 ? 1 : l === 3 ? 2 : 3);
/** A tap's level: as picked, or from its closeness for taps saved before the scale. */
export const levelOf = (k: { closeness: 1 | 2 | 3; level?: 1 | 2 | 3 | 4 | 5 }): 1 | 2 | 3 | 4 | 5 =>
  k.level ?? ({ 1: 2, 2: 3, 3: 5 } as const)[k.closeness];
