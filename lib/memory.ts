// Bridge remembers who you know (D40). A tap is A's own data (D29): kept per owner, never
// public, never matched across owners, and a remembered person only glows as a suggestion
// ("you told Bridge you know them"); a path still needs a tap in this run (rule 2).
// Keys and matching are pure; remember / recall / forget go through lib/db.ts.
import { deleteKnown, listKnown, upsertKnown, type KnownRow } from "./db";
import { getEnv } from "./env";
import type { DistributiveOmit, RunEvent } from "./events";
import { normName, normOrg } from "./people";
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

// The first link as host + path ("linktr.ee/kay"), else a full name. "You" (Text Bridge's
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

export function ownerKeyFor(x: Profile | { handle: string }): string | undefined {
  return "handle" in x ? handleKey(x.handle) : profileKey(x);
}

// normName plus the org when known, so namesakes at different orgs stay apart.
export function personKeyFor(p: { name: string; org?: string }): string {
  const o = p.org ? normOrg(p.org) : "";
  return o ? `${normName(p.name)}@${o}` : normName(p.name);
}

// Same org: equal after normOrg, or one is the other plus words ("Glow Recipe" / "Glow Recipe Inc").
function sameOrg(a: string, b: string): boolean {
  const x = normOrg(a), y = normOrg(b);
  if (!x || !y) return false;
  return x === y || (" " + x + " ").includes(" " + y + " ") || (" " + y + " ").includes(" " + x + " ");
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
    const k = known.find(k => names.has(normName(k.name)) && (!k.org || !p.org || sameOrg(k.org, p.org)));
    if (k) out.push({ person: p, known: k });
  }
  return out;
}

const dayLabel = (t: number) =>
  new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).replace(",", "");

// "You told Bridge you know Jordan Park (Sat Dec 6), know well". The note stays out of it.
export const memoryQuote = (k: Known) =>
  `You told Bridge you know ${k.name} (${dayLabel(k.lastSeen)}), ${k.closeness === 3 ? "know well" : "know a bit"}`;

// ---- Storage ----

/** Upserts taps for one owner (closeness, note, last_seen), then trims to MAX_KNOWN by last_seen. */
export function remember(ownerKey: string, taps: Remembered[], source: KnownSource, opts: { refresh?: boolean; now?: number } = {}): void {
  if (!memoryOn() || !ownerKey) return;
  const now = opts.now ?? Date.now();
  const rows = taps.filter(t => normName(t.name)).map(t => ({
    ownerKey, personKey: personKeyFor(t), name: t.name.trim(), org: t.org, closeness: t.closeness,
    note: t.note?.trim() || undefined, source, firstSeen: now, lastSeen: now,
  }));
  upsertKnown(rows, { refresh: opts.refresh ?? true, cap: MAX_KNOWN });
}

/** Everyone this owner told Bridge they know, newest first. Empty when memory is off. */
export function recall(ownerKey: string | undefined): Known[] {
  if (!memoryOn() || !ownerKey) return [];
  return listKnown(ownerKey);
}

/** Forgets everyone for an owner, or one person. Works even with MEMORY=0. */
export function forget(ownerKey: string, person?: { name: string; org?: string }): number {
  return deleteKnown(ownerKey, person ? personKeyFor(person) : undefined);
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
  if (!tapped || !k) { forget(owner, p); if (p.org) forget(owner, { name: p.name }); return; }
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
    out.push({ type: "person.suggested", personId: pid, dId, edgeId: edge.id, edge });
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
