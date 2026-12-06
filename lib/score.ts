// Path scoring (dev/docs/05-pipeline.md § Scoring, § Step 6 weakest-link labels, D22).
// Pure: no network or database. The worked example in 05 is the unit test.
import { normOrg } from "./people";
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

// Same-organisation links (D46). Sharing a normal company is fair evidence that two people know
// each other; sharing a university, hospital, government or very large company is not.
export const COMPANY_LINK = .35;        // a normal company, or B was found on D's own team page
export const BIG_ORG_LINK = .12;        // a university, hospital, government or very large org
export const OTHER_UNIT_LINK = .06;     // ... and their headlines name different departments or labs
export const BIG_ORG_PEOPLE = 12;       // more people than this at one org in a run = very large

const BIG_ORG_WORDS = /\b(university|universite|universidad|universitat|college|school|institute|hospital|health|government|ministry|city of|bank|group|holdings|metropolitan|area)\b/;
const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Very large by name, or by how many people this run has seen there (a corporate suffix like
// "Inc" says nothing about size, so a big company is caught by the count instead).
export function isBigOrg(org: string, people: Record<string, Person> = {}): boolean {
  if (BIG_ORG_WORDS.test(fold(org).replace(/[^a-z0-9]+/g, " "))) return true;
  const key = normOrg(org);
  if (!key) return false;
  const seen = Object.values(people).filter(p => p.id !== "a" && p.org && normOrg(p.org) === key).length;
  return seen > BIG_ORG_PEOPLE;
}

const UNIT_OF = /\b(?:department|dept|faculty|school|division|centre|center|institute|program|programme) (?:of|for) ([a-z][a-z &'-]*?)(?=\s*(?:,|;|\||\(|\)| at | @ | - |$))/g;
const LAB = /\b([a-z][a-z'-]*) (?:lab|laboratory)\b(?! (?:manager|technician|coordinator|assistant|lead|director|head))/g;
const NOT_A_LAB_NAME = new Set(["the", "a", "our", "research", "senior", "junior", "wet", "dry", "head", "of"]);

// The departments, faculties and labs a headline names ("Department of Molecular Genetics",
// "Morris Lab"), folded so "Röst Lab" = "rost lab".
export function unitsIn(headline?: string): string[] {
  if (!headline) return [];
  const h = fold(headline).replace(/\s+/g, " ");
  const units = [...h.matchAll(UNIT_OF)].map(m => m[1].trim());
  for (const m of h.matchAll(LAB)) if (!NOT_A_LAB_NAME.has(m[1])) units.push(`${m[1]} lab`);
  return [...new Set(units)];
}

const pageKey = (url?: string) => {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host.endsWith("linkedin.com")) return null;       // one host for everyone: says nothing about a team
    return `${host}${u.pathname.replace(/\/+$/, "")}`;
  } catch { return null; }
};

export type OrgLink = { strength: number; weakOrg: boolean };

// Is this a company path through a university or very large org? (Path has no field for it, so
// step 6 asks again when it explains the path.)
export const weakOrgPath = (path: Path, people: Record<string, Person>, dSourceUrl?: string) => {
  if (path.kind === "chain" && path.orgLink) {
    const i = path.orgLink;
    return companyLink(people[path.nodes[i]], people[path.nodes[i + 1]], people, i === path.nodes.length - 2 ? dSourceUrl : undefined).weakOrg;
  }
  return path.kind === "company" && companyLink(people[path.nodes[1]], people[path.nodes.at(-1)!], people, dSourceUrl).weakOrg;
};

// The B–D strength of a shared org. Full weight for a normal company, or when B's org evidence
// is the very page D was found on (a lab's team page: they are on the same team). A very large
// org gets BIG_ORG_LINK, and OTHER_UNIT_LINK when their headlines name different units.
export function companyLink(B: Person | undefined, D: Person | undefined, people: Record<string, Person>, dSourceUrl?: string): OrgLink {
  const org = D?.org ?? B?.org ?? "";
  const full = { strength: COMPANY_LINK, weakOrg: false };
  if (!isBigOrg(org, people)) return full;
  const bPage = pageKey(B?.orgEvidence?.url);
  if (bPage && [dSourceUrl, D?.orgEvidence?.url].some(u => pageKey(u) === bPage)) return full;
  const bu = unitsIn(B?.headline), du = unitsIn(D?.headline);
  const otherUnit = bu.length > 0 && du.length > 0 && !bu.some(u => du.includes(u));
  return { strength: otherUnit ? OTHER_UNIT_LINK : BIG_ORG_LINK, weakOrg: true };
}

export const closenessStrength = (c: 1 | 2 | 3) => ({ 3: 1, 2: .7, 1: .45 } as const)[c];

export const finalCloseness = (k: Know, n?: ParsedNote) =>
  Math.max(1, Math.min(3, k.closeness + (n?.closenessAdjust ?? 0))) as 1 | 2 | 3;

// Each hop past B → D costs this much (D50, the v2 value): a chain A → B → C → D outranks a
// one-hop path only when that path is weak (a 0.12 same-company link), never a strong one.
export const HOP_PENALTY = 0.6;

/** score = fit × weakest link × HOP_PENALTY per hop past the second × 0.5 when hesitant. */
export function scorePath(fit: number, s: number[], hesitant: boolean) {
  return fit * Math.min(...s) * HOP_PENALTY ** Math.max(0, s.length - 2) * (hesitant ? .5 : 1);
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// Ties: a chain after a shorter path (its extra hop would win the sum), then higher sum of link
// strengths, then fewer nodes. Variety: ≤ 2 per D and ≤ 2 per B.
const isChain = (p: Path) => (p.kind === "chain" ? 1 : 0);
export function pickTop(paths: Path[], n = 5): Path[] {
  const sorted = [...paths].sort((a, b) =>
    b.score - a.score || isChain(a) - isChain(b) || sum(b.linkStrengths) - sum(a.linkStrengths) || a.nodes.length - b.nodes.length);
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

// Edges that join nodes[i] and nodes[i + 1] (a path's edges also carry A–B receipts).
export const hopEdges = (path: Path, i: number) => {
  const [x, y] = [path.nodes[i], path.nodes[i + 1]];
  return path.edges.filter(e => (e.from === x && e.to === y) || (e.from === y && e.to === x));
};

// Edges that join the last two people: B and D, or C and D on a chain.
export const linkEdges = (path: Path) => hopEdges(path, path.nodes.length - 2);

export const RELATION_PHRASE: Record<Relation, string> = {
  cofounded: "co-founded together", worked_with: "worked together", same_team: "on the same team",
  hosted: "hosted them", guest_of: "guest appearance", coauthored: "co-authored",
  sponsored: "sponsored collab", collaborated: "collaborated", invested_in: "investor",
  mentored: "mentorship", other: "linked publicly",
};

const firstName = (p?: Person) => p?.name.split(/\s+/)[0] ?? "Someone";
const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

// The label for the weakest link (05 § Step 6). Uses path.linkStrengths, so rate the path first.
// weakOrg (D46): a company path through a very large org reads "both at", never "works at".
// A chain (D50) labels its weakest hop the same way: "Nikolai → Priya: co-authored (arxiv.org)".
export function weakestLabel(path: Path, people: Record<string, Person>, knows: Record<string, Know>, weakOrg = false): string {
  const s = path.linkStrengths;
  const index = s.length ? s.indexOf(Math.min(...s)) : 0;
  const [, first] = path.nodes;
  if (index === 0) {
    const how = knows[first]?.closeness === 3 ? "well" : "a bit";
    return `You → ${firstName(people[first])}: you know them ${how}`;
  }
  const [X, Y] = [people[path.nodes[index]], people[path.nodes[index + 1]]];
  const orgHop = path.kind === "company" || (path.kind === "chain" && path.orgLink === index);
  const org = Y?.org ?? X?.org ?? "the same org";
  if (orgHop && weakOrg) return `${firstName(X)} and ${firstName(Y)} are both at ${org}, a large organisation`;
  if (orgHop) return `${firstName(X)} works at ${org}`;
  const best = [...hopEdges(path, index)].sort((a, b) => b.confidence - a.confidence)[0];
  if (!best) return `${firstName(X)} → ${firstName(Y)}`;
  if (best.evidenceVia === "screenshot") return `${firstName(X)} → ${firstName(Y)}: mutual connection (your screenshot)`;   // D29
  if (best.evidenceVia === "linkedin") return `${firstName(X)} → ${firstName(Y)}: LinkedIn mutual (your LinkedIn)`;   // D54
  return `${firstName(X)} → ${firstName(Y)}: ${RELATION_PHRASE[best.relation]} (${domainOf(best.evidenceUrl)})`;
}

export type RateCtx = {
  fit: number;                                // fit(D), from the target
  people: Record<string, Person>;
  knows: Record<string, Know>;
  notes?: Record<string, ParsedNote>;
  dSourceUrl?: string;                        // the page D was found on (target.sourceUrl), D46
};

const sharesOrg = (b?: Person, d?: Person) => !!b?.org && !!d?.org && !!b.orgEvidence && normOrg(b.org) === normOrg(d.org);

// Fills linkStrengths, score, weakest and flags. A path whose first hop isn't tapped scores 0.
export function ratePath(path: Path, ctx: RateCtx): Path {
  const first = path.nodes[1];
  const know = ctx.knows[first];
  const note = ctx.notes?.[first];
  const a = know ? closenessStrength(finalCloseness(know, note)) : 0;
  let links: number[], weakOrg = false;
  if (path.kind === "known") links = [];
  else if (path.kind === "chain") {
    // Each hop on its own: the edge, with a shared org as its floor, or the org link itself (D46).
    links = path.nodes.slice(1, -1).map((_, k) => {
      const i = k + 1, [X, Y] = [ctx.people[path.nodes[i]], ctx.people[path.nodes[i + 1]]];
      const org = companyLink(X, Y, ctx.people, i === path.nodes.length - 2 ? ctx.dSourceUrl : undefined);
      if (path.orgLink === i) { weakOrg ||= org.weakOrg; return org.strength; }
      return Math.max(publicStrength(hopEdges(path, i)), sharesOrg(X, Y) ? org.strength : 0);
    });
  } else {
    const [B, D] = [ctx.people[first], ctx.people[path.nodes.at(-1)!]];
    const org = companyLink(B, D, ctx.people, ctx.dSourceUrl);
    // A verified edge and a shared org are not added together (D46): the edge decides, and the
    // shared org is only a floor, so a direct path never rates below the company path it replaced.
    links = [path.kind === "company" ? org.strength : Math.max(publicStrength(linkEdges(path)), sharesOrg(B, D) ? org.strength : 0)];
    weakOrg = path.kind === "company" && org.weakOrg;
  }
  const linkStrengths = [a, ...links];
  const hesitant = note?.willingToAsk === false;
  const flags: Path["flags"] = [];
  if (hesitant) flags.push("unsure");
  if (note?.lastContact === "years_ago") flags.push("dormant");     // a badge only (D22)
  const rated = { ...path, fit: ctx.fit, linkStrengths, score: scorePath(ctx.fit, linkStrengths, hesitant), flags };
  const index = linkStrengths.indexOf(Math.min(...linkStrengths));
  return { ...rated, weakest: { index, label: weakestLabel(rated, ctx.people, ctx.knows, weakOrg) } };
}
