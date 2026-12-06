// Her LinkedIn graph's store (D56): keys, ingest and lookups over li_people / li_links, owner-scoped.
// No run or booster imports, so the CRM import (her connections sync) can write degree 1 here.
import { liPhotoUrl } from "./li-photo";
import { deleteLiGraph, liCounts, liLinksFrom, liPeopleByName, liPeopleByUrls, putLiLinks, putLiPeople, searchLiPeople, type LiLinkRow, type LiPersonRow } from "./db";
import { normName, sameOrg } from "./people";
import type { Person } from "./types";

/** Her 2nd/3rd-degree rows kept per owner (oldest seen dropped first); 1st degree follows the sync's cap. */
export const MAX_LI_PEOPLE = 20_000;
export const LOOKUP_MAX = 25;

export const LINKEDIN_IN = /^https:\/\/([a-z]+\.)?linkedin\.com\/in\/[^/?#]+/i;

/** https://www.linkedin.com/in/{slug}/ (slug decoded, lowercase), or undefined when it isn't a profile url. */
export function liUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return undefined;
    const seg = u.pathname.split("/").filter(Boolean);
    if (seg[0] !== "in" || !seg[1]) return undefined;
    let slug = seg[1];
    try { slug = decodeURIComponent(slug); } catch { /* keep it */ }
    return `https://www.linkedin.com/in/${encodeURIComponent(slug.toLowerCase())}/`;
  } catch { return undefined; }
}

/** The name key a person is matched by: normName of the name before any ", MBA". */
export const nameKey = (name: string) => normName(name.split(",")[0]);
/** A shared link's b side when LinkedIn named her connection without a link: resolved by name at lookup. */
export const nameRef = (name: string) => `name:${nameKey(name)}`;

export type IngestPerson = { url: string; name: string; headline?: string; org?: string; location?: string; degree: 1 | 2 | 3; photo?: string };
export type IngestLink = { a: string; b?: string; bName?: string; via: "shared" | "connection" };

const clip = (s: string | undefined, n: number) => (s?.trim() ? s.trim().slice(0, n) : undefined);

/**
 * Stores a batch the extension read: people at their degree, and links. A shared link's b is her
 * 1st-degree connection: by url when the insight line linked them, else by name (`name:…`, resolved
 * at lookup against her connections). A link from someone not in this batch or her graph is dropped.
 */
export function ingest(ownerKey: string, body: { people: IngestPerson[]; links?: IngestLink[] }, now = Date.now()): { people: number; links: number; newLinks: number } {
  const people: LiPersonRow[] = [];
  const seen = new Set<string>();
  for (const p of body.people) {
    const url = liUrl(p.url);
    const key = nameKey(p.name);
    if (!url || !key || seen.has(url) || /^linkedin member$/i.test(p.name.trim())) continue;
    seen.add(url);
    people.push({ ownerKey, url, name: p.name.trim(), nameKey: key, degree: p.degree, seenAt: now,
      ...(clip(p.headline, 300) ? { headline: clip(p.headline, 300) } : {}), ...(clip(p.org, 120) ? { org: clip(p.org, 120) } : {}),
      ...(clip(p.location, 120) ? { location: clip(p.location, 120) } : {}), ...(liPhotoUrl(p.photo) ? { photoUrl: liPhotoUrl(p.photo) } : {}) });
  }
  // Someone a shared link names with a url is her connection: they join her 1st degree too.
  const bPeople = (body.links ?? []).filter(l => l.via === "shared" && l.b && l.bName && nameKey(l.bName)).map(l => ({ url: liUrl(l.b)!, name: l.bName!.trim() }))
    .filter(b => b.url && !seen.has(b.url));
  for (const b of bPeople) { seen.add(b.url); people.push({ ownerKey, url: b.url, name: b.name, nameKey: nameKey(b.name), degree: 1, seenAt: now }); }
  putLiPeople(people, MAX_LI_PEOPLE);
  const known = new Set([...people.map(p => p.url), ...liPeopleByUrls(ownerKey, [...new Set((body.links ?? []).map(l => liUrl(l.a)).filter((u): u is string => !!u))]).map(p => p.url)]);
  const links: LiLinkRow[] = [];
  for (const l of body.links ?? []) {
    const a = liUrl(l.a);
    const b = l.b ? liUrl(l.b) : l.bName && nameKey(l.bName) ? nameRef(l.bName) : undefined;
    if (!a || !b || a === b || !known.has(a)) continue;
    links.push({ ownerKey, a, b, via: l.via, seenAt: now, ...(l.bName?.trim() ? { bName: l.bName.trim().slice(0, 100) } : {}) });
  }
  const newLinks = putLiLinks(links);
  return { people: people.length, links: links.length, newLinks };
}

/** Her connections from a sync (or "Check mutuals"), as degree 1. Called by the CRM import. */
export function graphFromConnections(ownerKey: string, people: { name: string; headline?: string; url: string; photo?: string }[], now = Date.now()): void {
  ingest(ownerKey, { people: people.map(p => ({ ...p, degree: 1 as const })), links: [] }, now);
}

// ---- Lookup ----

export type Bridge = { name: string; url?: string; headline?: string; photoUrl?: string };
export type GraphPerson = { name: string; url: string; headline?: string; org?: string; location?: string; degree: 1 | 2 | 3; bridges: Bridge[]; seenAt: number; photoUrl?: string };

/** The 1st-degree people behind these shared links: by url, or by an exact name among her connections. */
function bridgesFor(ownerKey: string, links: LiLinkRow[]): Bridge[] {
  const urls = links.filter(l => !l.b.startsWith("name:")).map(l => l.b);
  const byUrl = new Map(liPeopleByUrls(ownerKey, urls).map(p => [p.url, p]));
  const out: Bridge[] = [];
  const seen = new Set<string>();
  for (const l of links) {
    if (l.via !== "shared") continue;
    let b: Bridge | undefined;
    if (l.b.startsWith("name:")) {
      const key = l.b.slice(5);
      const firsts = liPeopleByName(ownerKey, key).filter(p => p.degree === 1);
      // One connection by that name: that's them. None or several: LinkedIn's own words, by name.
      b = firsts.length === 1 ? { name: firsts[0].name, url: firsts[0].url, ...(firsts[0].headline ? { headline: firsts[0].headline } : {}), ...(firsts[0].photoUrl ? { photoUrl: firsts[0].photoUrl } : {}) } : undefined;
      if (!b && firsts.length === 0 && l.bName) b = { name: l.bName };
    } else {
      const p = byUrl.get(l.b);
      if (p) b = { name: p.name, url: p.url, ...(p.headline ? { headline: p.headline } : {}), ...(p.photoUrl ? { photoUrl: p.photoUrl } : {}) };
    }
    const k = b ? (b.url ?? `name:${nameKey(b.name)}`) : "";
    if (b && !seen.has(k)) { seen.add(k); out.push(b); }
  }
  return out;
}

function withBridges(ownerKey: string, rows: LiPersonRow[]): GraphPerson[] {
  const links = liLinksFrom(ownerKey, rows.filter(r => r.degree === 2).map(r => r.url));
  return rows.map(r => ({
    name: r.name, url: r.url, degree: r.degree, seenAt: r.seenAt,
    ...(r.headline ? { headline: r.headline } : {}), ...(r.org ? { org: r.org } : {}), ...(r.location ? { location: r.location } : {}),
    ...(r.photoUrl ? { photoUrl: r.photoUrl } : {}),
    bridges: r.degree === 2 ? bridgesFor(ownerKey, links.filter(l => l.a === r.url)) : [],
  }));
}

const words = (q: string) => q.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter(w => w.length >= 2).slice(0, 6);

/** GET /api/li/graph: her people by name or org (every word), or one by profile url, closest degree first. */
export function lookup(ownerKey: string, q: { q?: string; url?: string }, limit = LOOKUP_MAX): GraphPerson[] {
  const url = liUrl(q.url);
  if (url) return withBridges(ownerKey, liPeopleByUrls(ownerKey, [url]));
  const w = words(q.q ?? "");
  if (!w.length) return [];
  return withBridges(ownerKey, searchLiPeople(ownerKey, w, limit));
}

/** Does this person's headline or org name `org`? */
const atOrg = (r: Pick<LiPersonRow, "org" | "headline">, org: string) =>
  (!!r.org && sameOrg(r.org, org)) || (!!r.headline && sameOrg(r.headline.split(/\s+(?:at|@)\s+/i).slice(1).join(" ").split(/[|·,]/)[0] ?? "", org))
  || (!!r.headline && (" " + r.headline.toLowerCase() + " ").includes(" " + org.toLowerCase() + " "));

/**
 * A run's person in her graph: by LinkedIn url first, else the exact name key with an org that
 * agrees (when the person has an org, the row's org or headline must name it; with no org, the
 * name must be unique in her graph). Never surname-only.
 */
export function graphMatch(ownerKey: string, p: Pick<Person, "name" | "org" | "urls">): GraphPerson | undefined {
  const urls = p.urls.map(liUrl).filter((u): u is string => !!u);
  const byUrl = liPeopleByUrls(ownerKey, urls).sort((a, b) => a.degree - b.degree)[0];
  if (byUrl) return withBridges(ownerKey, [byUrl])[0];
  const key = nameKey(p.name);
  if (!key || key.split(" ").length < 2) return undefined;
  const rows = liPeopleByName(ownerKey, key);
  const hit = p.org ? rows.filter(r => atOrg(r, p.org!)) : rows.length === 1 ? rows : [];
  return hit.length ? withBridges(ownerKey, [hit.sort((a, b) => a.degree - b.degree)[0]])[0] : undefined;
}

/** Whether this owner has a graph at all (LinkedIn on and something read): the cheap gate for runs. */
export const hasGraph = (ownerKey?: string) => {
  if (!ownerKey) return false;
  const c = liCounts(ownerKey).byDegree;
  return c[1] + c[2] + c[3] > 0;
};

/** Everything in her graph and her jobs (with "forget everything"). */
export const forgetGraph = (ownerKey: string) => deleteLiGraph(ownerKey);
