// Boosters: ways for the user to add people public research missed, without ever inventing a
// link. #29 "Know anyone at {org}?" only adds a person when a search result proves they work
// there (the org-ring rule, 05 § Step 4); #31 (LinkedIn connections) and #30 (a mutuals
// screenshot) add A's own data, always labelled as such (D29). The results go back to the
// client as events, since the phase-1 stream may already be closed.
import { importConnections } from "./crm";
import { ingest as graphIngest } from "./li-store";
import { listRunsByOwner, sameOwner, saveSnapshot } from "./db";
import { requireEnv } from "./env";
import type { DistributiveOmit, RunEvent } from "./events";
import { linkedInEvidenceText, parseLinkedInTitle, snippetHeadline } from "./linkedin";
import { edgeKey, exactCounts } from "./graph";
import { isFatal, llm } from "./llm";
import { adoptPhoto } from "./li-photo";
import { noteHash } from "./notes";
import { applyMerge, indexFor, normHandle, normName, normOrg, profileKey } from "./people";
import { mutualsPrompt, type MutualsOut } from "./prompts/mutuals";
import type { RunHandle } from "./registry";
import { applyKnow, rerankIfRanked, tapsClosedReason, tapsOpen } from "./runner";
import type { ConnectionsBody, KnowNameBody, LinkedInMutualsBody, LinkedInPerson, MutualsBody } from "./schemas";
import { rankPaths } from "./steps/6-rank";
import { canonicalUrl, search, toIsoDate, type SearchResult } from "./search";
import { headlineOrgs, linkedInColleague } from "./steps/extract";
import { edgeId, hasFullName, newMid } from "./steps/shared";
import type { Connection, Edge, KnownName, Near, Person, RunSnapshot } from "./types";
import { escapeRe, norm, orgEvidenceOk } from "./verify";
import { knowNameObjective } from "./objectives";
import { timeoutSignal, anySignal } from "./http";

export type BoostEvent = DistributiveOmit<Extract<RunEvent, { type: "person.near" | "person.suggested" | "people.merged" }>, "seq" | "t">;

export type OrgProof = { name: string; headline?: string; url: string; quote: string };

// Same org: equal after normOrg, or one is the other plus words ("Glow Recipe" / "Glow Recipe Inc").
export function orgMatches(a: string, b: string): boolean {
  const x = normOrg(a), y = normOrg(b);
  if (!x || !y) return false;
  return x === y || (" " + x + " ").includes(" " + y + " ") || (" " + y + " ").includes(" " + x + " ");
}

// A snippet sentence counts only if it names the person and the org together and says something
// about the job, so "spoke at a Glow Recipe launch" alone is not proof of working there.
const WORKS = /\b(joins?|joined|works?|working|head|manager|director|lead|leads|team|vp|founder|ceo|cto|coo|engineer|designer|partnerships?|recruit\w*|staff|employee)\b/i;
const orgMatchesIn = (sentence: string, org: string) => {
  const s = " " + normOrg(sentence) + " ", o = normOrg(org);
  return !!o && s.includes(" " + o + " ");
};

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n/).map(s => s.trim()).filter(Boolean);

/**
 * The first search result that proves `name` works at `org`: a LinkedIn profile title whose
 * name and org match (the quote is the title, checked against title + snippet), or a sentence of
 * a snippet that names them in full, passing orgEvidenceOk. Pure, so it's unit-tested directly.
 * A garbled title (several pages' titles run together) proves nothing, and when the person's own
 * profile names a different current org, nothing about `org` counts (D49 follow-up).
 */
export function proveAtOrg(name: string, org: string, results: SearchResult[]): OrgProof | null {
  const want = normName(name);
  if (!want) return null;
  if (!ownOrgAllows(ownProfile(name, results).profile, org)) return null;
  const ref = { name, aliases: [] };
  for (const r of results) {
    if (garbledTitle(r.title, name)) continue;
    const li = parseLinkedInTitle(r.title, r.url);
    if (!li) continue;
    if (normName(li.name) !== want || !li.org || !orgMatches(li.org, org)) continue;
    if (!orgEvidenceOk(r.title, { name: li.name, aliases: [name] }, org, linkedInEvidenceText(r.title, r.snippet))) continue;
    return { name: li.name, ...(li.headline ? { headline: li.headline } : {}), url: r.url, quote: r.title };
  }
  for (const r of results) {
    if (/linkedin\.com/i.test(r.url)) continue;
    for (const s of sentences(r.snippet)) {
      if (s.length > 300 || !norm(s).includes(norm(name)) || !orgMatchesIn(s, org) || !WORKS.test(s)) continue;
      if (orgEvidenceOk(s, ref, org, r.snippet)) return { name: name.trim(), url: r.url, quote: s };
    }
  }
  return null;
}

// ---- Names the user said they know (D49), checked on search results only ----

// Live round six: Exa returned Arina Hemati's profile titled "Arina Hemati - Creative Director &
// Conten…Province Apothecary | Organic Canadian …All Products — Province ApothecaryHome | Arina
// Hemati…": several pages' titles run together. The org in it came from another page, not her
// headline (she is Founder of Barclay Media). A cut title glued to the next word, three or more
// " | " (after the "| LinkedIn" suffix), or the name again after a "|" or "…" marks one.
const GLUED_CUT = /…(?=[\p{L}\p{N}])/u;

export function garbledTitle(title: string, name?: string): boolean {
  const t = title.replace(/\s*[|·\-–—]\s*LinkedIn\b.*$/i, "");
  if (GLUED_CUT.test(t) || (t.match(/\s\|\s/g) ?? []).length >= 3) return true;
  return !!name?.trim() && new RegExp(`[|…]\\s*${escapeRe(name.trim())}`, "i").test(t);
}

// The first title of a garbled run: up to the first cut ("…"), else the first " | ".
export function cleanTitle(title: string): string {
  const cut = title.search(GLUED_CUT);
  if (cut >= 0) return title.slice(0, cut + 1);
  const pipe = title.search(/\s\|\s/);
  return pipe >= 0 ? title.slice(0, pipe) : title;
}

// "### Founder & Creative Director - [Barclay Media](https://…) (Current)" in a profile snippet.
const CURRENT = /^#{2,4}\s+(.+?)\s+-\s+\[?([^\]\n]+?)\]?(?:\([^)\n]*\))?\s*\(Current\)\s*$/gim;

export function currentRoles(snippet: string): { role: string; org: string; line: string }[] {
  return [...snippet.matchAll(CURRENT)].map(m => ({ role: m[1].trim(), org: m[2].trim(), line: `${m[1].trim()} - ${m[2].trim()} (Current)` }));
}

/** The named person's own LinkedIn profile, as their search results show it (titles and snippets only). */
export type KnownProfile = { name: string; url: string; quote: string; headline?: string; org?: string; orgs: string[] };

/**
 * The person's own profile among the results: LinkedIn /in/ results whose (clean) title names
 * them. Their current orgs come from a clean title, the snippet's "(Current)" roles and its
 * headline. `urls` are those results, which are checked here and never read as pages.
 */
export function ownProfile(name: string, results: Pick<SearchResult, "url" | "title" | "snippet">[]): { profile?: KnownProfile; urls: string[] } {
  const want = normName(name);
  const mine = results.flatMap(r => {
    if (!want || !/linkedin\.com\/in\//i.test(r.url)) return [];
    const garbled = garbledTitle(r.title, name);
    const li = parseLinkedInTitle(garbled ? cleanTitle(r.title) : r.title, r.url);
    return li && normName(li.name) === want ? [{ r, li, garbled, roles: currentRoles(r.snippet ?? "") }] : [];
  });
  if (!mine.length) return { urls: [] };
  const urls = [...new Set(mine.map(m => canonicalUrl(m.r.url)))];
  const orgs = [...new Set(mine.flatMap(m => [
    ...(m.li.org ? [m.li.org] : []), ...m.roles.map(x => x.org),
    ...headlineOrgs(snippetHeadline(m.r.snippet ?? "").split("\n")[0]),
  ]))];
  const titled = mine.find(m => !m.garbled && m.li.org);
  const role = mine.flatMap(m => m.roles.map(x => ({ ...x, url: m.r.url })))[0];
  const first = titled ?? mine.find(m => !m.garbled) ?? mine[0];
  const base = { name: first.li.name, orgs };
  if (titled) return { urls, profile: { ...base, url: titled.r.url, quote: titled.r.title.trim(), org: titled.li.org, ...(titled.li.headline ? { headline: titled.li.headline } : {}) } };
  if (role) return { urls, profile: { ...base, url: role.url, quote: role.line, org: role.org, headline: role.role } };
  const headline = first.li.headline ?? (snippetHeadline(first.r.snippet ?? "").split("\n")[0] || undefined);
  return { urls, profile: { ...base, url: first.r.url, quote: (first.garbled ? cleanTitle(first.r.title) : first.r.title).trim(), ...(orgs[0] ? { org: orgs[0] } : {}), ...(headline ? { headline } : {}) } };
}

// Their own profile naming only other current orgs rules the target's org out.
const ownOrgAllows = (p: KnownProfile | undefined, org: string) => !p?.orgs.length || p.orgs.some(o => orgMatches(o, org));

export type KnownMatch = { atOrg: { dId: string; proof: OrgProof }[]; profile?: KnownProfile; own: string[]; checked: number };

/**
 * Where a name the user gave is publicly linked to a target's org (D49 follow-up), as a pure
 * function of the search results: `slots[i][j]` are the results of target i's j-th name query.
 * Every target is checked against every result's title and snippet, in search order then rank,
 * so the answer never depends on which search returned first or on any page cap. A target is
 * matched when proveAtOrg passes, or when the person's own clean LinkedIn title passes the
 * colleague check; never when their own profile names a different current org.
 */
export function matchKnown(name: string, targets: { id: string; org?: string }[], slots: Pick<SearchResult, "url" | "title" | "snippet">[][][]): KnownMatch {
  const seen = new Set<string>();
  const all: SearchResult[] = [];
  for (const r of slots.flat(2)) {
    const u = canonicalUrl(r.url);
    if (seen.has(u)) continue;
    seen.add(u);
    all.push({ provider: "", snippetOnly: false, ...r, snippet: r.snippet ?? "" });
  }
  const { profile, urls } = ownProfile(name, all);
  const atOrg: KnownMatch["atOrg"] = [];
  for (const t of targets) {
    if (!t.org || !ownOrgAllows(profile, t.org)) continue;
    const proof = proveAtOrg(name, t.org, all) ?? colleagueProof(name, t.org, all);
    if (proof) atOrg.push({ dId: t.id, proof });
  }
  return { atOrg, ...(profile ? { profile } : {}), own: urls, checked: targets.length };
}

// The step-4 colleague check (extract.ts linkedInColleague) on the person's own clean titles.
function colleagueProof(name: string, org: string, results: SearchResult[]): OrgProof | null {
  for (const r of results) {
    if (garbledTitle(r.title, name)) continue;
    const c = linkedInColleague(r.title, r.url, r.snippet, org);
    if (c && normName(c.name) === normName(name)) return { name: c.name, ...(c.headline ? { headline: c.headline } : {}), url: r.url, quote: c.quote };
  }
  return null;
}

const KNOW_NAME_MS = 7_000;

export type KnowNameResult =
  | { ok: true; person: Person; near: Near; orgEvidence: { url: string; quote: string }; events: BoostEvent[] }
  | { ok: false; reason: string };

/**
 * #29: two searches for the typed name at D's org. On proof, the person joins the index and D's
 * org ring with that evidence; the caller taps them. With no proof, nothing is added.
 */
export async function knowName(h: RunHandle, dId: string, name: string, signal?: AbortSignal): Promise<KnowNameResult> {
  const d = h.snap.people[dId];
  const org = d?.org;
  if (!org) return { ok: false, reason: "We don't know where this target works, so we can't check" };
  const fail = { ok: false as const, reason: `couldn't confirm they work at ${org}` };
  const sig = anySignal(timeoutSignal(KNOW_NAME_MS), signal);
  const queries = [`"${name}" "${org}"`, `site:linkedin.com/in "${name}" "${org}"`];
  // Two calls; search() itself queues them on the shared search pool.
  const lists = await Promise.all(queries.map(q => search(q, 5, sig, h, knowNameObjective(name, org)).catch(() => [] as SearchResult[])));
  const proof = proveAtOrg(name, org, lists.flat());
  if (!proof) return fail;
  return addToOrgRing(h, dId, org, proof);
}

/**
 * D49: a proof matchKnown found for a name the user gave with the goal. The person joins D's org
 * ring with it (the runner taps them as the person.near arrives); the events are returned for
 * the caller to emit.
 */
export function knownToOrgRing(h: RunHandle, dId: string, proof: OrgProof): BoostEvent[] {
  const org = h.snap.people[dId]?.org;
  if (!org) return [];
  const r = addToOrgRing(h, dId, org, proof);
  return r.ok ? r.events : [];
}

/**
 * D49 follow-up: a given name with no public link to any target is still tapped, as A's own
 * declaration: the person (with their own org and headline when their profile was found) joins
 * the index but no ring and gets no edge, so no path can go through them (rules 1 and 2).
 * Returns the person tapped, or null when taps are closed.
 */
export function declareKnown(h: RunHandle, k: KnownName, profile?: KnownProfile): Person | null {
  const want = normName(k.name);
  let pid = Object.values(h.snap.people).find(p => p.id !== "a" && [p.name, ...p.aliases].some(n => normName(n) === want))?.id;
  if (!pid) {
    const r = indexFor(h).add({ mid: newMid(), name: profile?.name ?? k.name.trim(), url: profile?.url ?? "", quote: profile?.quote ?? "",
      ...(profile?.org ? { org: profile.org } : {}), ...(profile?.headline ? { role: profile.headline } : {}) });
    if (r.merged) {
      applyMerge(h.snap, r.merged.into, r.merged.from);
      h.emit({ type: "people.merged", into: r.merged.into, from: r.merged.from });
    }
    pid = r.id;
  }
  if (pid === "a" || h.snap.targets.some(t => t.person.id === pid)) return null;
  const p = h.snap.people[pid];
  if (profile?.org && p.org && orgMatches(p.org, profile.org)) p.orgEvidence ??= { url: profile.url, quote: profile.quote };
  if (h.snap.knows[pid]) return p;
  const tap = applyKnow(h, { personId: pid, closeness: k.closeness ?? 2, ...(k.note ? { voiceNote: k.note } : {}) });
  return tap.ok ? p : null;
}

export type RouteResult = { status: number; body: unknown };

const isTarget = (h: RunHandle, dId: string) => h.snap.targets.some(t => t.person.id === dId);

/** POST /api/run/:id/know-name, minus the HTTP plumbing: on proof the person is also tapped (closeness 2). */
export async function knowNameRoute(h: RunHandle, body: KnowNameBody, signal?: AbortSignal, opts: { remember?: boolean } = {}): Promise<RouteResult> {
  if (!isTarget(h, body.dId)) return { status: 404, body: { error: `Unknown target: ${body.dId}` } };
  if (!tapsOpen(h)) return { status: 409, body: { error: tapsClosedReason(h) } };
  try { requireEnv("SEARCH_API_KEY"); } catch (e) { return { status: 503, body: { error: (e as Error).message } }; }
  const r = await knowName(h, body.dId, body.name, signal);
  if (!r.ok) return { status: 200, body: r };
  const tap = applyKnow(h, { personId: r.person.id, closeness: 2 }, opts);   // saves the snapshot
  if (!tap.ok) return { status: tap.status, body: { error: tap.error } };
  const know = h.snap.knows[r.person.id];
  return { status: 200, body: { ok: true, person: r.person, near: r.near, know, events: r.events } };
}

function addToOrgRing(h: RunHandle, dId: string, org: string, proof: OrgProof): KnowNameResult {
  const events: BoostEvent[] = [];
  const r = indexFor(h).add({ mid: newMid(), name: proof.name, org, url: proof.url, quote: proof.quote, ...(proof.headline ? { role: proof.headline } : {}) });
  if (r.merged) {
    applyMerge(h.snap, r.merged.into, r.merged.from);
    events.push({ type: "people.merged", into: r.merged.into, from: r.merged.from });
  }
  const pid = r.id;
  if (pid === "a" || pid === dId) return { ok: false, reason: pid === "a" ? "That's you" : "That's the target" };
  const person = h.snap.people[pid];
  person.org ??= org;
  if (!orgMatches(person.org, org)) return { ok: false, reason: `${person.name} is listed at ${person.org}, not ${org}` };
  const orgEvidence = { url: proof.url, quote: proof.quote };
  person.orgEvidence ??= orgEvidence;
  const list = (h.snap.near[dId] ??= []);
  let near = list.find(n => n.personId === pid);
  if (!near) { near = { personId: pid, ring: "org" }; list.push(near); }
  events.push({ type: "person.near", dId, ring: near.ring, person: structuredClone(person), orgEvidence: person.orgEvidence });
  return { ok: true, person: structuredClone(person), near: { ...near }, orgEvidence: person.orgEvidence, events };
}

// ---- #31 LinkedIn connections ----

// A big employer can hold hundreds of A's connections; the org ring stays readable.
export const MAX_CONNECTIONS_PER_TARGET = 15;

// From Dec 20, 2026 LinkedIn's export has no Company / Position columns, so a row may carry a name only.
const connectionQuote = (c: Connection) => !c.company ? "your LinkedIn connection (no company in export)"
  : `${c.position ? `${c.position} at` : "Works at"} ${c.company} (your LinkedIn connection)`;

/**
 * The A–person edge behind a "LinkedIn connection" glow (D29): A's own export, never public
 * evidence. Stored once; aLinked points at it so later orbit matches glow too.
 */
function importEdge(h: RunHandle, pid: string, c: Connection): Edge {
  const quote = connectionQuote(c);
  const url = c.url ?? "";
  const e = storeBoostEdge(h, { id: edgeId("a", pid, url || "import", quote), from: "a", to: pid, relation: "other",
    evidenceUrl: url, evidenceQuote: quote, evidenceVia: "import", pageDate: toIsoDate(c.connectedOn) ?? "unknown",
    confidence: 0.5, foundVia: ["import"] });
  h.snap.aLinked[pid] ??= e.id;
  return e;
}

/**
 * Stores a booster edge once per link, like storeEdge in step 4 (edgeKey, PR #98): the same id or
 * the same edgeKey (a re-uploaded CSV or screenshot, a url under www. and without, a merged
 * person) updates the stored edge in place, keeping its id, so suggestions and aLinked keep
 * pointing at it. A stronger edge already stored (page evidence) is kept as it is.
 */
export function storeBoostEdge(h: RunHandle, edge: Edge): Edge {
  const key = edgeKey(edge);
  const have = h.snap.edges.find(x => x.id === edge.id) ?? h.snap.edges.find(x => edgeKey(x) === key);
  if (!have) {
    h.snap.edges.push(edge);
    return edge;
  }
  const foundVia = [...new Set([...have.foundVia, ...edge.foundVia])];
  if (edge.confidence >= have.confidence) Object.assign(have, { ...edge, id: have.id, foundVia });
  else have.foundVia = foundVia;
  return have;
}

function suggest(h: RunHandle, pid: string, dId: string, edge: Edge, events: BoostEvent[]) {
  if (h.snap.dismissed.includes(pid)) return;
  const list = (h.snap.suggested[pid] ??= []);
  if (list.some(s => s.dId === dId)) return;
  list.push({ dId, edgeId: edge.id });
  events.push({ type: "person.suggested", personId: pid, dId, edgeId: edge.id, edge });
}

export type ConnectionsResult = { events: BoostEvent[]; matched: number; added: number };

/**
 * Stores A's connections and applies them (#31): orbit people whose name and org match a
 * connection glow as suggestions, and connections at a target's org join that target's org ring
 * with `orgEvidence.via = "import"`. A connection who *is* the target glows on the target.
 * A row with no company (the post-Dec-2026 export) only glows an orbit person whose full name
 * (two or more tokens) matches exactly; it never joins an org ring, which needs the company.
 */
export function applyConnections(h: RunHandle, connections: Connection[]): ConnectionsResult {
  h.snap.connections = connections;
  const events: BoostEvent[] = [];
  const byName = new Map<string, Connection[]>();
  for (const c of connections) {
    const k = normName(c.name);
    if (k.split(" ").length < 2) continue;
    byName.set(k, [...(byName.get(k) ?? []), c]);
  }
  const match = (p: Person) => {
    const named = [p.name, ...p.aliases].flatMap(n => byName.get(normName(n)) ?? []);
    return named.find(c => c.company && p.org && orgMatches(c.company, p.org)) ?? named.find(c => !c.company);
  };

  let matched = 0, added = 0;
  const targets = h.snap.targets.map(t => t.person.id);
  // Orbit people (and targets) already found.
  for (const dId of targets) {
    for (const pid of [dId, ...(h.snap.near[dId] ?? []).map(n => n.personId)]) {
      const p = h.snap.people[pid];
      const c = p && pid !== "a" ? match(p) : undefined;
      if (!c) continue;
      matched++;
      suggest(h, pid, dId, importEdge(h, pid, c), events);
    }
  }
  // Connections at a target's org join its org ring.
  for (const dId of targets) {
    const d = h.snap.people[dId];
    if (!d?.org) continue;
    const here = connections.filter(c => c.company && orgMatches(c.company, d.org!) && normName(c.name).split(" ").length >= 2);
    for (const c of here.slice(0, MAX_CONNECTIONS_PER_TARGET)) {
      if (normName(c.name) === normName(d.name)) continue;            // the target: handled above
      const r = indexFor(h).add({ mid: newMid(), name: c.name, org: d.org, url: c.url ?? "", quote: connectionQuote(c), ...(c.position ? { role: c.position } : {}) });
      if (r.merged) {
        applyMerge(h.snap, r.merged.into, r.merged.from);
        events.push({ type: "people.merged", into: r.merged.into, from: r.merged.from });
      }
      const pid = r.id;
      if (pid === "a" || targets.includes(pid)) continue;
      const p = h.snap.people[pid];
      p.org ??= d.org;
      if (!orgMatches(p.org, d.org)) continue;
      const list = (h.snap.near[dId] ??= []);
      if (!list.some(n => n.personId === pid)) {
        p.orgEvidence ??= { url: c.url ?? "", quote: connectionQuote(c), via: "import" };
        list.push({ personId: pid, ring: "org" });
        added++;
        events.push({ type: "person.near", dId, ring: "org", person: structuredClone(p), orgEvidence: p.orgEvidence });
      }
      suggest(h, pid, dId, importEdge(h, pid, c), events);
    }
  }
  return { events, matched, added };
}

/** POST /api/run/:id/connections, minus the HTTP plumbing. Saves the snapshot. */
export function connectionsRoute(h: RunHandle, body: ConnectionsBody): RouteResult {
  if (!tapsOpen(h)) return { status: 409, body: { error: tapsClosedReason(h) } };
  const r = applyConnections(h, body.connections);
  saveSnapshot(h.snap);
  return { status: 200, body: { ok: true, ...r } };
}

// ---- #30 mutuals screenshot ----

const PLATFORM: Record<string, string> = {
  instagram: "Instagram", linkedin: "LinkedIn", x: "X", twitter: "X", tiktok: "TikTok", other: "social media",
};

const isAName = (h: RunHandle, name: string, handle?: string) => {
  const a = h.snap.people.a;
  if (!a) return false;
  const nn = normName(name);
  const hs = a.handles.map(normHandle);
  return (!!nn && [a.name, ...a.aliases].some(x => normName(x) === nn)) || (!!handle && hs.includes(normHandle(handle)));
};

function screenshotEdge(h: RunHandle, from: string, to: string, quote: string): Edge {
  return storeBoostEdge(h, { id: edgeId(from, to, "screenshot", quote), from, to, relation: "other", evidenceUrl: "",
    evidenceQuote: quote, evidenceVia: "screenshot", pageDate: "unknown", confidence: 0.5, foundVia: ["screenshot"] });
}

export type MutualsResult = { platform: string; events: BoostEvent[]; matched: number; added: number };

/**
 * Applies the names read off a screenshot of D's mutuals (D29). Everyone named is, by the
 * screenshot, connected to both A and D: they get a B–D edge ("mutual connection (your
 * screenshot)") in D's linked ring and an A–B edge that makes them glow. People already in the
 * index are matched (handle, then name), so a known orbit chip glows instead of a duplicate.
 */
export function applyMutuals(h: RunHandle, dId: string, out: MutualsOut): MutualsResult {
  const d = h.snap.people[dId];
  const where = PLATFORM[out.platform.trim().toLowerCase()] ?? PLATFORM.other;
  const events: BoostEvent[] = [];
  const seen = new Set<string>();
  let matched = 0, added = 0;
  for (const m of out.people) {
    const name = m.name.trim();
    const handle = m.handle?.trim() ? "@" + normHandle(m.handle) : undefined;
    if (!name || (!hasFullName(name) && !handle) || isAName(h, name, handle)) continue;
    if (normName(name) === normName(d.name)) continue;
    const r = indexFor(h).add({ mid: newMid(), name, ...(handle ? { handle } : {}), url: "", quote: "" });
    if (r.merged) {
      applyMerge(h.snap, r.merged.into, r.merged.from);
      events.push({ type: "people.merged", into: r.merged.into, from: r.merged.from });
    }
    const pid = r.id;
    if (pid === "a" || pid === dId || seen.has(pid)) continue;
    seen.add(pid);
    if (r.isNew) added++; else matched++;
    const bd = screenshotEdge(h, dId, pid, `Shown as a mutual connection of ${d.name} on ${where} (your screenshot)`);
    const list = (h.snap.near[dId] ??= []);
    const near = list.find(n => n.personId === pid);
    if (!near) list.push({ personId: pid, ring: "linked" });
    else near.ring = "linked";
    events.push({ type: "person.near", dId, ring: "linked", person: structuredClone(h.snap.people[pid]), edge: bd });
    const ab = screenshotEdge(h, "a", pid, `Shown as your mutual with ${d.name} on ${where} (your screenshot)`);
    h.snap.aLinked[pid] ??= ab.id;
    suggest(h, pid, dId, ab, events);
  }
  return { platform: out.platform, events, matched, added };
}

/**
 * POST /api/run/:id/mutuals, minus the HTTP plumbing. The image is only passed to the vision
 * call (which is never cached) and is not kept anywhere once this returns.
 */
export async function mutualsRoute(h: RunHandle, body: MutualsBody, signal?: AbortSignal): Promise<RouteResult> {
  if (!isTarget(h, body.dId)) return { status: 404, body: { error: `Unknown target: ${body.dId}` } };
  if (!tapsOpen(h)) return { status: 409, body: { error: tapsClosedReason(h) } };
  try { requireEnv("OPENROUTER_API_KEY"); requireEnv("MODEL_VISION"); } catch (e) { return { status: 503, body: { error: (e as Error).message } }; }
  let out: MutualsOut | null;
  try {
    out = await llm({
      tier: "strong", prompt: mutualsPrompt.build({ targetName: h.snap.people[body.dId].name }), schema: mutualsPrompt.schema,
      images: [body.image], signal, tag: "mutuals",
    }, h);
  } catch (e) {
    if (isFatal(e)) return { status: 503, body: { error: (e as Error).message } };
    throw e;
  }
  if (!out) return { status: 502, body: { error: "Couldn't read names from that screenshot" } };
  const r = applyMutuals(h, body.dId, out);
  saveSnapshot(h.snap);
  return { status: 200, body: { ok: true, ...r, names: out.people.length } };
}

// ---- D54: LinkedIn mutuals, read in A's own browser ----

const LINKEDIN_IN = /^https:\/\/([a-z]+\.)?linkedin\.com\/in\/[^/?#]+/i;
const surname = (name: string) => normName(name).split(" ").filter(w => w.length >= 3).at(-1) ?? "";

/**
 * D's own LinkedIn profile url, if the run knows one: one of D's urls, else a /in/ url among D's
 * source, org evidence or edges whose slug carries D's surname (a profile seen on someone else's
 * page is not theirs).
 */
export function linkedInUrlFor(snap: RunSnapshot, dId: string): string | undefined {
  const d = snap.people[dId];
  if (!d) return undefined;
  const own = d.urls.find(u => LINKEDIN_IN.test(u));
  if (own) return own;
  const last = surname(d.name).replace(/\s/g, "");
  const slugHas = (u: string) => !!last && (profileKey(u) ?? "").replace(/[^a-z]/g, "").includes(last.replace(/[^a-z]/g, ""));
  const t = snap.targets.find(x => x.person.id === dId);
  const cands = [t?.sourceUrl, d.orgEvidence?.url, ...snap.edges.filter(e => e.from === dId || e.to === dId).map(e => e.evidenceUrl)];
  return cands.find((u): u is string => !!u && LINKEDIN_IN.test(u) && slugHas(u));
}

export type RunTargets = { runId: string; goal: string; status: string; createdAt: number; targets: { dId: string; name: string; org?: string; linkedinUrl?: string }[] };

/** GET /api/crm/targets: the owner's 3 newest runs with targets, newest first. */
export function runTargets(ownerKey: string, limit = 3): RunTargets[] {
  return listRunsByOwner(ownerKey, 20).filter(s => s.targets.length).slice(0, limit).map(s => ({
    runId: s.id, goal: s.goal, status: s.status, createdAt: s.createdAt,
    targets: s.targets.map(t => {
      const url = linkedInUrlFor(s, t.person.id);
      return { dId: t.person.id, name: t.person.name, ...(t.person.org ? { org: t.person.org } : {}), ...(url ? { linkedinUrl: url } : {}) };
    }),
  }));
}

export const LINKEDIN_MUTUAL_NOTE = "LinkedIn mutual connection";
export const linkedInMutualQuote = (b: string, d: string) => `LinkedIn shows ${b} as a mutual connection with ${d}`;

/** How the edges and the tap of a LinkedIn mutual are worded: "Check mutuals" (D54) or her graph (D56). */
export type LinkedInLabel = { bd: (b: string, d: string) => string; ab: (b: string, d: string) => string; note: string };
const MUTUAL_LABEL: LinkedInLabel = {
  bd: linkedInMutualQuote, ab: (b, d) => `${b} is your LinkedIn connection (a mutual with ${d})`, note: LINKEDIN_MUTUAL_NOTE,
};

export function linkedInEdge(h: RunHandle, from: string, to: string, url: string, quote: string): Edge {
  return storeBoostEdge(h, { id: edgeId(from, to, "linkedin", quote), from, to, relation: "other", evidenceUrl: url,
    evidenceQuote: quote, evidenceVia: "linkedin", pageDate: "unknown", confidence: 0.5, foundVia: ["linkedin"] });
}

export type LinkedInMutualsResult = { events: BoostEvent[]; matched: number; added: number; tapped: number; people: string[]; accepted: LinkedInPerson[] };

/**
 * Applies the mutuals LinkedIn showed A for target D (D54, A's own data labelled as hers, D29).
 * Each is A's 1st-degree connection and D's: a labelled B–D edge in D's linked ring ("LinkedIn
 * shows B as a mutual connection with D", evidenceVia "linkedin", never counted as verified), an
 * A–B receipt, and a tap (closeness 1, "LinkedIn mutual connection") unless A already tapped B,
 * so A → B → D forms (rule 2: B is A's own connection). People already in the index are matched
 * by profile url, then name. The caller saves, emits and re-ranks.
 */
export function applyLinkedInMutuals(h: RunHandle, dId: string, mutuals: LinkedInPerson[], profileUrl?: string, label: LinkedInLabel = MUTUAL_LABEL): LinkedInMutualsResult {
  const d = h.snap.people[dId];
  const events: BoostEvent[] = [];
  const seen = new Set<string>();
  const people: string[] = [];
  const accepted: LinkedInPerson[] = [];
  let matched = 0, added = 0, tapped = 0;
  const dUrl = profileUrl && LINKEDIN_IN.test(profileUrl) ? profileUrl : linkedInUrlFor(h.snap, dId) ?? "";
  const aKeys = new Set((h.snap.people.a?.urls ?? []).map(u => profileKey(u)).filter(Boolean));
  for (const m of mutuals) {
    const name = m.name.trim();
    if (!hasFullName(name) || isAName(h, name) || aKeys.has(profileKey(m.url))) continue;
    if (normName(name) === normName(d.name) || d.urls.some(u => profileKey(u) && profileKey(u) === profileKey(m.url))) continue;
    const r = indexFor(h).add({ mid: newMid(), name, url: m.url, quote: "", ...(m.headline ? { role: m.headline } : {}) });
    if (r.merged) {
      applyMerge(h.snap, r.merged.into, r.merged.from);
      events.push({ type: "people.merged", into: r.merged.into, from: r.merged.from });
    }
    const pid = r.id;
    if (pid === "a" || pid === dId || seen.has(pid) || h.snap.targets.some(t => t.person.id === pid)) continue;
    seen.add(pid);
    people.push(pid);
    accepted.push(m);
    if (r.isNew) added++; else matched++;
    const p = h.snap.people[pid];
    adoptPhoto(h.snap, pid, m.photo);   // D62: her LinkedIn's photo of them, on the person.near below
    const bd = linkedInEdge(h, dId, pid, dUrl || m.url, label.bd(p.name, d.name));
    const list = (h.snap.near[dId] ??= []);
    const near = list.find(n => n.personId === pid);
    if (!near) list.push({ personId: pid, ring: "linked" });
    else { near.ring = "linked"; delete near.via; delete near.depth; }
    events.push({ type: "person.near", dId, ring: "linked", person: structuredClone(p), edge: bd });
    const ab = linkedInEdge(h, "a", pid, m.url, label.ab(p.name, d.name));
    h.snap.aLinked[pid] ??= ab.id;
    suggest(h, pid, dId, ab, events);   // glows live in an open app; the tap below shows on its next load
    if (!h.snap.knows[pid] && !h.snap.dismissed.includes(pid)) {
      // The note is a label, not a voice note to read: parsed here, so no model call (D54).
      h.snap.parsedNotes[pid] = { closenessAdjust: 0, sharedContext: label.note, lastContact: "unknown", willingToAsk: true, hash: noteHash(label.note) };
      const tap = applyKnow(h, { personId: pid, closeness: 1, voiceNote: label.note });
      if (tap.ok) tapped++;
      else delete h.snap.parsedNotes[pid];
    }
  }
  return { events, matched, added, tapped, people, accepted };
}

/**
 * POST /api/run/:id/mutuals with { owner, dId, mutuals } (D54), minus the HTTP plumbing. Only the
 * run's owner may add to it. The mutuals also join her CRM as LinkedIn connections. Saves, emits
 * the events on the run (so an open app or lab updates), refreshes the honesty counter (unchanged
 * by these edges) and re-ranks a run that was already ranked.
 */
export function linkedInMutualsRoute(h: RunHandle, ownerKey: string, body: LinkedInMutualsBody): RouteResult {
  if (!sameOwner(h.snap.ownerKey, ownerKey)) return { status: 403, body: { error: "This run belongs to someone else" } };
  if (!isTarget(h, body.dId)) return { status: 404, body: { error: `Unknown target: ${body.dId}` } };
  if (!tapsOpen(h)) return { status: 409, body: { error: tapsClosedReason(h) } };
  const r = applyLinkedInMutuals(h, body.dId, body.mutuals, body.profileUrl);
  const crm = r.accepted.length ? importConnections(ownerKey, r.accepted) : { saved: 0 };
  // D56: LinkedIn showed D as a connection of each mutual: D joins her graph (2nd degree) with those links.
  const dUrl = body.profileUrl && LINKEDIN_IN.test(body.profileUrl) ? body.profileUrl : linkedInUrlFor(h.snap, body.dId);
  const d = h.snap.people[body.dId];
  if (dUrl && r.accepted.length) {
    graphIngest(ownerKey, {
      people: [{ url: dUrl, name: d.name, degree: 2, ...(d.headline ? { headline: d.headline } : {}), ...(d.org ? { org: d.org } : {}) }],
      links: r.accepted.map(m => ({ a: dUrl, b: m.url, bName: m.name, via: "shared" as const })),
    });
  }
  for (const e of r.events) h.emit(e);
  Object.assign(h.snap.stats, exactCounts(h.snap));
  h.emit({ type: "stats", stats: { ...h.snap.stats } });
  saveSnapshot(h.snap);
  const paths = rankPaths(h.snap).filter(p => p.nodes.at(-1) === body.dId && p.nodes.length === 3 && r.people.includes(p.nodes[1])).length;
  void rerankIfRanked(h);
  return { status: 200, body: { ok: true, added: r.added, matched: r.matched, tapped: r.tapped, paths, saved: crm.saved } };
}
