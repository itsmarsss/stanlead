// Boosters: ways for the user to add people public research missed, without ever inventing a
// link. #29 "Know anyone at {org}?" only adds a person when a search result proves they work
// there (the org-ring rule, 05 § Step 4). The results go back to the client as events, since
// the phase-1 stream may already be closed.
import { requireEnv } from "./env";
import type { DistributiveOmit, RunEvent } from "./events";
import { linkedInEvidenceText, parseLinkedInTitle } from "./linkedin";
import { applyMerge, indexFor, normName, normOrg } from "./people";
import type { RunHandle } from "./registry";
import { applyKnow, tapsClosedReason, tapsOpen } from "./runner";
import type { KnowNameBody } from "./schemas";
import { search, type SearchResult } from "./search";
import { newMid } from "./steps/shared";
import type { Near, Person } from "./types";
import { norm, orgEvidenceOk } from "./verify";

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
  const sig = AbortSignal.any([AbortSignal.timeout(KNOW_NAME_MS), ...(signal ? [signal] : [])]);
  const queries = [`"${name}" "${org}"`, `site:linkedin.com/in "${name}" "${org}"`];
  // Two calls; search() itself queues them on the shared search pool.
  const lists = await Promise.all(queries.map(q => search(q, 5, sig, h).catch(() => [] as SearchResult[])));
  const proof = proveAtOrg(name, org, lists.flat());
  if (!proof) return fail;
  return addToOrgRing(h, dId, org, proof);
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
