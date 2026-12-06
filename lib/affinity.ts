// Lead affinity (dev/docs/05-pipeline.md § Step 4 → Lead affinity, D39, #54 Idea 1). The model
// still proposes the follow-up searches; this code decides which runs first, leaning toward A's
// world: a lead that names someone A is linked to, A's org, school, city, platform or niche
// runs before one that doesn't, and a lead back to a site already read runs later. Pure and
// deterministic: the same leads and snapshot always give the same order and the same feed line.
import type { RunSnapshot } from "./types";
import { normHandle } from "./people";
import { jaccard } from "./places";
import { escapeRe, norm, pageNamesOrg, tok } from "./verify";

/** The weights, in one place. Starting guesses (#54): tune them on the spike's goals. */
export const AFFINITY = {
  footprint: 4,       // names someone A is publicly linked to (aLinked names or handles)
  org: 3,             // names one of A's orgs (normOrg tokens)
  place: 2,           // names A's school or city
  platform: 1.5,      // on a platform A is active on
  topicMax: 2,        // × keyword Jaccard against A's topics
  domainPage: -1,     // per page already read from the domain the lead goes back to
} as const;

export type LeadIn = { q: string; lead: string; domain?: string };

export type AFootprint = {
  names: string[]; handles: string[]; orgs: string[];
  schools: string[]; locations: string[]; platforms: string[]; topics: string[];
};

export type Reason = { kind: "footprint" | "org" | "place" | "platform" | "topic" | "domain"; weight: number; text: string };
export type Affinity = { score: number; reasons: Reason[] };

/** A's footprint from the snapshot: people A is linked to, A's orgs (passed in) and the profile's world. */
export function footprintOf(snap: Pick<RunSnapshot, "aLinked" | "people" | "normalized">, orgs: string[]): AFootprint {
  const linked = Object.keys(snap.aLinked).map(id => snap.people[id]).filter(p => p && p.id !== "a");
  const n = snap.normalized;
  return {
    names: linked.map(p => p.name),
    handles: linked.flatMap(p => p.handles),
    orgs,
    schools: n?.schools ?? [], locations: n?.locations ?? [], platforms: n?.platforms ?? [], topics: n?.topics ?? [],
  };
}

const has = (hay: string, phrase: string) => {
  const p = norm(phrase);
  return p.length >= 2 && new RegExp(`(^|[^a-z0-9])${escapeRe(p)}([^a-z0-9]|$)`).test(hay);
};

// Words a platform shows up as in a search ("YouTube collab", site:youtube.com, "episode 12").
const PLATFORM_WORDS: Record<string, string[]> = {
  youtube: ["youtube", "youtu"], tiktok: ["tiktok"], instagram: ["instagram", "reels"], twitch: ["twitch"],
  podcast: ["podcast", "episode"], substack: ["substack", "newsletter"], newsletter: ["newsletter", "substack"],
  linkedin: ["linkedin"], twitter: ["twitter"], x: ["twitter"], github: ["github"], medium: ["medium"],
};

const STOP = new Set(["with", "from", "about", "this", "that", "their", "the", "and", "for", "page", "team"]);
const keywords = (s: string) => tok(norm(s)).filter(w => w.length >= 3 && !STOP.has(w));

export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

/** Pages read per domain (the lead round's −1 per page). */
export function pagesByDomain(urls: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const u of urls) { const h = hostOf(u); if (h) m.set(h, (m.get(h) ?? 0) + 1); }
  return m;
}

/**
 * The domain a lead goes back to: its site: operator, else the read page it follows up (the one
 * whose title shares the most words with the lead, at least two). "" when it points nowhere known.
 */
export function leadDomain(l: Pick<LeadIn, "q" | "lead">, read: { url: string; title: string }[]): string {
  const site = l.q.match(/\bsite:([^\s/]+)/i)?.[1];
  if (site) return site.toLowerCase().replace(/^www\./, "");
  const lw = new Set(keywords(`${l.q} ${l.lead}`));
  let best = "", most = 1;
  for (const p of read) {
    const n = new Set(keywords(p.title).filter(w => lw.has(w))).size;
    if (n > most) { most = n; best = hostOf(p.url); }
  }
  return best;
}

export function affinity(l: LeadIn, a: AFootprint, pagesReadByDomain: Map<string, number>): Affinity {
  const hay = norm(`${l.q} ${l.lead}`);
  const reasons: Reason[] = [];
  const add = (kind: Reason["kind"], weight: number, text: string) => reasons.push({ kind, weight, text });

  const name = a.names.find(x => has(hay, x)) ?? a.handles.find(h => normHandle(h).length >= 3 && has(hay, normHandle(h)));
  if (name) add("footprint", AFFINITY.footprint, `mentions ${name}, linked to you`);
  const org = a.orgs.find(o => pageNamesOrg({ text: hay }, o));
  if (org) add("org", AFFINITY.org, `mentions ${org}, like you`);
  const place = [...a.schools, ...a.locations].find(p => has(hay, p));
  if (place) add("place", AFFINITY.place, `mentions ${place}, like you`);
  const domain = l.domain ?? "";
  const platform = a.platforms.find(p => {
    const k = norm(p).replace(/[^a-z0-9]/g, "");
    return (PLATFORM_WORDS[k] ?? [k]).some(w => w && (has(hay, w) || domain.includes(w)));
  });
  if (platform) add("platform", AFFINITY.platform, `on ${platform}, like you`);
  const topicWords = a.topics.flatMap(keywords);
  const j = topicWords.length ? jaccard(keywords(hay), topicWords) : 0;
  if (j > 0) add("topic", Math.round(AFFINITY.topicMax * j * 100) / 100, "close to your niche");
  const seen = domain ? pagesReadByDomain.get(domain) ?? 0 : 0;
  if (seen) add("domain", AFFINITY.domainPage * seen, `${seen} page${seen === 1 ? "" : "s"} already read from ${domain}`);

  const score = Math.round(reasons.reduce((s, r) => s + r.weight, 0) * 100) / 100;
  return { score, reasons };
}

/** The feed line's "why": the strongest reason toward A's world, when the lead leans that way. */
export function affinityNote(x: Affinity): string {
  if (x.score <= 0) return "";
  const best = x.reasons.filter(r => r.weight > 0).sort((p, q) => q.weight - p.weight)[0];
  return best ? best.text : "";
}

/** Leads in run order: highest affinity first; ties keep the model's order. */
export function rankLeads<L extends LeadIn>(leads: L[], a: AFootprint, pagesReadByDomain: Map<string, number>): (L & { affinity: Affinity })[] {
  return leads
    .map((l, i) => ({ ...l, affinity: affinity(l, a, pagesReadByDomain), i }))
    .sort((x, y) => y.affinity.score - x.affinity.score || x.i - y.i)
    .map(({ i: _i, ...l }) => l as L & { affinity: Affinity });
}
