// Boosters: ways for the user to add people public research missed, without ever inventing a
// link. #29 "Know anyone at {org}?" only adds a person when a search result proves they work
// there (the org-ring rule, 05 § Step 4); #31 (LinkedIn connections) and #30 (a mutuals
// screenshot) add A's own data, always labelled as such (D29). The results go back to the
// client as events, since the phase-1 stream may already be closed.
import { saveSnapshot } from "./db";
import { requireEnv } from "./env";
import type { DistributiveOmit, RunEvent } from "./events";
import { linkedInEvidenceText, parseLinkedInTitle } from "./linkedin";
import { edgeKey } from "./graph";
import { isFatal, llm } from "./llm";
import { applyMerge, indexFor, normHandle, normName, normOrg } from "./people";
import { mutualsPrompt, type MutualsOut } from "./prompts/mutuals";
import type { RunHandle } from "./registry";
import { applyKnow, tapsClosedReason, tapsOpen } from "./runner";
import type { ConnectionsBody, KnowNameBody, MutualsBody } from "./schemas";
import { search, toIsoDate, type SearchResult } from "./search";
import { edgeId, hasFullName, newMid } from "./steps/shared";
import type { Connection, Edge, Near, Person } from "./types";
import { norm, orgEvidenceOk } from "./verify";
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
 */
export function proveAtOrg(name: string, org: string, results: SearchResult[]): OrgProof | null {
  const want = normName(name);
  if (!want) return null;
  const ref = { name, aliases: [] };
  for (const r of results) {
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
 * D49: the same proof for a name the user gave with the goal, on results step 4 already fetched
 * for `"{name}" "{org}"`. On proof the person joins D's org ring (the runner taps them as the
 * person.near arrives); the events are returned for the caller to emit. No proof, no events.
 */
export function knownToOrgRing(h: RunHandle, dId: string, name: string, results: Pick<SearchResult, "url" | "title" | "snippet">[]): BoostEvent[] {
  const org = h.snap.people[dId]?.org;
  if (!org) return [];
  const proof = proveAtOrg(name, org, results.map(r => ({ provider: "", snippetOnly: false, ...r })));
  if (!proof) return [];
  const r = addToOrgRing(h, dId, org, proof);
  return r.ok ? r.events : [];
}

export type RouteResult = { status: number; body: unknown };

const isTarget = (h: RunHandle, dId: string) => h.snap.targets.some(t => t.person.id === dId);

/** POST /api/run/:id/know-name, minus the HTTP plumbing: on proof the person is also tapped (closeness 2). */
export async function knowNameRoute(h: RunHandle, body: KnowNameBody, signal?: AbortSignal): Promise<RouteResult> {
  if (!isTarget(h, body.dId)) return { status: 404, body: { error: `Unknown target: ${body.dId}` } };
  if (!tapsOpen(h)) return { status: 409, body: { error: tapsClosedReason(h) } };
  try { requireEnv("SEARCH_API_KEY"); } catch (e) { return { status: 503, body: { error: (e as Error).message } }; }
  const r = await knowName(h, body.dId, body.name, signal);
  if (!r.ok) return { status: 200, body: r };
  const tap = applyKnow(h, { personId: r.person.id, closeness: 2 });   // saves the snapshot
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
