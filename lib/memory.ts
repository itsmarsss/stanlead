// StanLead remembers who you know (D40). A tap is A's own data (D29): kept per owner, never
// public, never matched across owners, and a remembered person only glows as a suggestion
// ("you told StanLead you know them"); a path still needs a tap in this run (rule 2).
// Keys and matching are pure; remember / recall / forget go through lib/db.ts.
import { canonicalOwner, deleteCrmExtras, deleteKnown, listKnown, upsertKnown, type KnownRow } from "./db";
import { getEnv } from "./env";
import { adoptPhoto } from "./li-photo";
import type { DistributiveOmit, RunEvent } from "./events";
import { normHandle, normName, normOrg, profileKey as profileUrlKey } from "./people";
import type { RunHandle } from "./registry";
import type { Edge, Know, Person, Profile } from "./types";

export type Known = KnownRow;
export type KnownSource = Known["source"];
export type Remembered = { name: string; org?: string; closeness: Know["closeness"]; note?: string };

// The most people kept per owner; the least recently seen go first.
export const MAX_KNOWN = 500;

export const memoryOn = () => getEnv().MEMORY;

// ---- Keys (pure) ----

const PHONE = /^\+?[\d\s().-]{7,}$/;

// "sms:+15551234567" for a phone, "sms:kay@icloud.com" for an iMessage email.
export function handleKey(handle: string): string | undefined {
  const h = handle.trim().toLowerCase();
  if (!h) return undefined;
  if (PHONE.test(h)) return `sms:+${h.replace(/\D/g, "")}`;
  return `sms:${h}`;
}

// The first link as host + path ("linktr.ee/kay"), else a full name. "You" (Text StanLead's
// placeholder) and one-word names are too weak to key anyone's memory.
export function profileKey(p: Profile): string | undefined {
  for (const link of p.links) {
    try {
      const u = new URL(link);
      const host = u.hostname.toLowerCase().replace(/^www\./, "");
      const path = u.pathname.replace(/\/+$/, "").toLowerCase();
      if (host) return `web:${host}${path}`;
    } catch { /* not a URL: try the next one */ }
  }
  const n = normName(p.name);
  return n.split(" ").length >= 2 ? `name:${n}` : undefined;
}

/** The owner key for a run's profile or a Text StanLead handle, resolved to her canonical key (D57). */
export function ownerKeyFor(x: Profile | { handle: string }): string | undefined {
  const k = "handle" in x ? handleKey(x.handle) : profileKey(x);
  return k && canonicalOwner(k);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The owner key for the CRM's `owner` claim (D51): the user's own link, keyed exactly as a run
 * keys its profile's first link ("https://github.com/itsmarsss" and "github.com/itsmarsss" are
 * both "web:github.com/itsmarsss"), or a Text StanLead handle (phone or iMessage email). A claim,
 * not a login (issue #119). Anything else is undefined. Pure: no alias lookup (ownerKeyForClaim).
 */
export function claimKey(owner: string): string | undefined {
  const o = owner.trim();
  if (!o) return undefined;
  if (PHONE.test(o) || EMAIL.test(o)) return handleKey(o);
  const link = /^https?:\/\//i.test(o) ? o : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(o) ? `https://${o}` : undefined;
  if (!link) return undefined;
  try { if (!new URL(link).hostname.includes(".")) return undefined; } catch { return undefined; }
  return profileKey({ name: "", links: [link] });
}

/**
 * The owner key every route uses: the claim's key (claimKey), or the key it is linked to when she
 * said that link is also her (D57), so her GitHub and her LinkedIn read and write one network.
 */
export function ownerKeyForClaim(owner: string): string | undefined {
  const k = claimKey(owner);
  return k && canonicalOwner(k);
}

// normName plus the org when known, so namesakes at different orgs stay apart. With the owner's
// rows, a row for the same person keeps its key (see rowFor): the org is the volatile part.
export function personKeyFor(p: { name: string; org?: string }, existing: Known[] = []): string {
  const row = rowFor(p, existing)[0];
  if (row) return row.personKey;
  const o = p.org ? normOrg(p.org) : "";
  return o ? `${normName(p.name)}@${o}` : normName(p.name);
}

// Same org: equal after normOrg, or one is the other plus words ("Glow Recipe" / "Glow Recipe Inc").
function sameOrg(a: string, b: string): boolean {
  const x = normOrg(a), y = normOrg(b);
  if (!x || !y) return false;
  return x === y || (" " + x + " ").includes(" " + y + " ") || (" " + y + " ").includes(" " + x + " ");
}

const orgsAgree = (a?: string, b?: string) => !a || !b || sameOrg(a, b);

/**
 * The owner's rows that are this person, earliest first_seen first: the same normName and orgs
 * that agree (one missing, or sameOrg). Live, Dec 6: Frank was tapped as "frank spadafora" in
 * one run and "frank spadafora@in good company podcast" in the next, because the org came from
 * an uncached model call; that gave 4 rows for 2 people. When an org-less name fits rows at two
 * different orgs, only its org-less rows count (namesakes stay apart).
 */
export function rowFor<K extends Pick<Known, "name" | "org" | "firstSeen" | "personKey">>(p: { name: string; org?: string }, existing: K[]): K[] {
  const nn = normName(p.name);
  const hits = existing.filter(k => normName(k.name) === nn && orgsAgree(k.org, p.org));
  const orgs = hits.map(k => k.org as string | undefined).filter((o): o is string => !!o);
  const ok = orgs.every(o => sameOrg(o, orgs[0])) ? hits : hits.filter(k => !k.org);
  return ok.sort((a, b) => a.firstSeen - b.firstSeen || a.personKey.localeCompare(b.personKey));
}

/** Several rows for one person become the first one's key: earliest first_seen, latest last_seen, max closeness. */
export function collapseRows(rows: Known[]): Known {
  const newest = [...rows].sort((a, b) => b.lastSeen - a.lastSeen)[0];
  const org = newest.org ?? rows.find(r => r.org)?.org;
  const note = newest.note ?? rows.find(r => r.note)?.note;
  return {
    ...newest, personKey: rows[0].personKey, ...(org ? { org } : {}), ...(note ? { note } : {}),
    firstSeen: Math.min(...rows.map(r => r.firstSeen)), lastSeen: Math.max(...rows.map(r => r.lastSeen)),
    closeness: Math.max(...rows.map(r => r.closeness)) as Known["closeness"],
  };
}

/**
 * The remembered row for each person, if any: the normalised full name (two or more tokens)
 * equals a name or alias of theirs, and when both sides have an org, the orgs match.
 * `known` is newest first (recall's order), so the latest tap wins.
 */
export function matchKnown(known: Known[], people: Person[]): { person: Person; known: Known }[] {
  const out: { person: Person; known: Known }[] = [];
  for (const p of people) {
    const names = new Set([p.name, ...p.aliases].map(normName).filter(n => n.split(" ").length >= 2));
    const k = known.find(k => sameIdentity(k, p)) ??
      known.find(k => names.has(normName(k.name)) && (!k.org || !p.org || sameOrg(k.org, p.org)));
    if (k) out.push({ person: p, known: k });
  }
  return out;
}

/** A row's identity keys: profile urls ("linkedin.com/in/cole-ashworth") and handles ("@itsmarsss"). */
export function identityKeys(x: { urls?: string[]; handles?: string[] }): Set<string> {
  const urls = (x.urls ?? []).map(profileUrlKey).filter((k): k is string => !!k);
  const handles = (x.handles ?? []).map(h => normHandle(h)).filter(h => h.length >= 3).map(h => `@${h}`);
  return new Set([...urls, ...handles]);
}

/**
 * Saved rows match by URL or handle first (D51): one of the row's profile urls or handles is the
 * person's too, and their names share a word, so a profile url seen on someone else's mention
 * ("Rachel quoted on Deena's profile") never makes Rachel the saved Deena.
 */
export function sameIdentity(k: Pick<Known, "name" | "urls" | "handles">, p: Pick<Person, "name" | "aliases" | "urls" | "handles">): boolean {
  const mine = identityKeys(k);
  if (!mine.size) return false;
  const theirs = identityKeys(p);
  if (![...mine].some(x => theirs.has(x))) return false;
  const words = new Set(normName(k.name).split(" ").filter(Boolean));
  return [p.name, ...p.aliases].some(n => normName(n).split(" ").some(w => words.has(w)));
}

const dayLabel = (t: number) =>
  new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", "");

// "You told StanLead you know Jordan Park (Sat Dec 6), know well". The note stays out of it.
export const memoryQuote = (k: Known) =>
  `You told StanLead you know ${k.name} (${dayLabel(k.lastSeen)}), ${k.closeness === 3 ? "know well" : "know a bit"}`;

// ---- Storage ----

/**
 * Upserts taps for one owner (closeness, note, last_seen), then trims to MAX_KNOWN by last_seen.
 * A tap for someone already remembered under another org spelling (or none) reuses that row's
 * key; duplicate rows for them collapse into one (collapseRows), and a refreshing tap records
 * an org the row lacked.
 */
export function remember(ownerKey: string, taps: Remembered[], source: KnownSource, opts: { refresh?: boolean; now?: number } = {}): void {
  if (!memoryOn() || !ownerKey) return;
  ownerKey = canonicalOwner(ownerKey);   // a run started before she linked this identity (D57)
  const now = opts.now ?? Date.now();
  const refresh = opts.refresh ?? true;
  let existing = listKnown(ownerKey);
  const rows: Known[] = [];
  for (const t of taps.filter(t => normName(t.name))) {
    const same = rowFor(t, existing);
    if (same.length > 1 || (refresh && same[0] && !same[0].org && t.org)) {
      const kept = collapseRows(same);
      const row = refresh && !kept.org && t.org ? { ...kept, org: t.org } : kept;
      for (const r of same) deleteKnown(ownerKey, r.personKey);
      upsertKnown([row], { refresh: true, cap: MAX_KNOWN });
      existing = [...existing.filter(r => !same.includes(r)), row];
    }
    const row: Known = {
      ownerKey, personKey: same[0]?.personKey ?? personKeyFor(t), name: t.name.trim(), org: t.org, closeness: t.closeness,
      note: t.note?.trim() || undefined, source, firstSeen: now, lastSeen: now,
    };
    rows.push(row);
    if (!same.length) existing = [...existing, row];
  }
  upsertKnown(rows, { refresh, cap: MAX_KNOWN });
}

/** Everyone this owner told StanLead they know, newest first. Empty when memory is off. */
export function recall(ownerKey: string | undefined): Known[] {
  if (!memoryOn() || !ownerKey) return [];
  return listKnown(canonicalOwner(ownerKey));
}

/**
 * Forgets everyone for an owner, or one person: every row that is them (rowFor), so an org found
 * in one run and not another can't leave a row behind. Works even with MEMORY=0.
 */
export function forget(ownerKey: string, person?: { name: string; org?: string }): number {
  ownerKey = canonicalOwner(ownerKey);
  if (!person) { deleteCrmExtras(ownerKey); return deleteKnown(ownerKey); }
  const keys = new Set([personKeyFor(person), ...rowFor(person, listKnown(ownerKey)).map(r => r.personKey)]);
  let n = 0;
  for (const k of keys) { deleteCrmExtras(ownerKey, k); n += deleteKnown(ownerKey, k); }
  return n;
}

// ---- Runs ----

const sourceFor = (ownerKey: string): KnownSource => (ownerKey.startsWith("sms:") ? "text" : "tap");

/**
 * Called by applyKnow after a tap is saved. A tap is remembered; an untap or "I don't know
 * them" forgets that person. A replay run never refreshes a row already remembered (its taps
 * usually repeat the source run's), it can only add someone new.
 */
export function rememberTap(h: RunHandle, personId: string, tapped: boolean): void {
  const owner = h.snap.ownerKey;
  if (!owner || !memoryOn()) return;
  const p = h.snap.people[personId];
  const k = h.snap.knows[personId];
  if (!p || personId === "a") return;
  if (!tapped || !k) { forget(owner, p); return; }
  remember(owner, [{ name: p.name, org: p.org, closeness: k.closeness, note: k.voiceNote }], sourceFor(owner),
    { refresh: !h.snap.sourceRunId });
}

/** The A–person edge behind a memory glow. Kept out of snap.edges, so it can't reach a path or a card. */
export function memoryEdge(pid: string, k: Known): Edge {
  const quote = memoryQuote(k);
  return {
    id: `mem_${pid}_${k.lastSeen}`, from: "a", to: pid, relation: "other", evidenceUrl: "", evidenceQuote: quote,
    evidenceVia: "memory", pageDate: "unknown", confidence: 0.5, foundVia: ["memory"],
  };
}

export const isMemoryEdgeId = (id: string) => id.startsWith("mem_");

type Suggested = DistributiveOmit<Extract<RunEvent, { type: "person.suggested" }>, "seq" | "t">;

/**
 * Suggestions for remembered people among the given (pid, dId) pairs. Records them in
 * snap.suggested and returns the events; skips dismissed, already tapped and already suggested.
 */
export function memorySuggestions(h: RunHandle, known: Known[], pairs: { pid: string; dId: string }[]): Suggested[] {
  const out: Suggested[] = [];
  if (!known.length) return out;
  for (const { pid, dId } of pairs) {
    const p = h.snap.people[pid];
    if (!p || pid === "a" || h.snap.knows[pid] || h.snap.dismissed.includes(pid)) continue;
    const m = matchKnown(known, [p])[0];
    if (!m) continue;
    const list = (h.snap.suggested[pid] ??= []);
    if (list.some(s => s.dId === dId)) continue;
    const edge = memoryEdge(pid, m.known);
    list.push({ dId, edgeId: edge.id });
    // D62: the photo her LinkedIn showed for them, sent with the suggestion.
    const photo = adoptPhoto(h.snap, pid, m.known.photoUrl);
    out.push({ type: "person.suggested", personId: pid, dId, edgeId: edge.id, edge, ...(photo ? { person: structuredClone(p) } : {}) });
  }
  return out;
}

/**
 * The read path: recalls the owner's people once, then glows each remembered person the moment
 * a target or orbit event names them. Emits on a microtask so the suggestion follows the
 * person.near that introduced the person on every subscriber.
 */
export function watchMemory(h: RunHandle): void {
  let known: Known[] | undefined;
  // Orbit people only arrive in phase 1; letting go then keeps the run sweepable when idle.
  const un = h.subscribe(h.lastSeq, e => {
    if (e.type === "research.done" || (e.type === "error" && !e.recoverable)) { un(); return; }
    const pair = e.type === "person.near" ? { pid: e.person.id, dId: e.dId }
      : e.type === "target.found" ? { pid: e.target.person.id, dId: e.target.person.id } : undefined;
    if (!pair) return;
    known ??= recall(h.snap.ownerKey);
    if (!known.length) return;
    queueMicrotask(() => { for (const s of memorySuggestions(h, known!, [pair])) h.emit(s); });
  });
}
