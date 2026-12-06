// The personal CRM (dev/docs/08-personal-crm.md, D51): Save stores one person from a page the
// user is looking at; the list and forget routes read and delete them. Rows live in known_people
// (D40) with the CRM columns; receipts in crm_evidence, nudges in crm_nudges. Everything a save
// stores is A's own data, labelled as hers (D29): never public proof, never a path by itself.
// Merging is pure (mergeSave); storage goes through lib/db.ts.
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  addEvidence, deleteCrmExtras, deleteKnown, listCrmRows, listEvidence, listNudges, putCrmRows, trimLinkedIn,
  type CrmRow, type EvidenceRow, type EvidenceVia, type NudgeKind,
} from "./db";
import { liPhotoField } from "./li-photo";
import { forgetGraph, graphFromConnections } from "./li-store";
import { MAX_KNOWN, memoryOn, personKeyFor, rowFor, sameIdentity } from "./memory";
import { normName } from "./people";
import { canonicalUrl } from "./search";

// ---- Contract (dev/docs/04-api-and-events.md § Personal CRM) ----

const httpUrl = z.string().trim().max(2000).url().refine(u => /^https?:\/\//i.test(u), "must be an http(s) URL");
const short = (max: number) => z.string().trim().min(1).max(max);

// The old typed owner claim (D51). Ignored since D67: the session is the owner; kept optional so an
// older extension build still validates.
export const CrmOwner = z.string().max(300).optional();
export const CrmSaveBody = z.object({
  owner: CrmOwner,
  person: z.object({
    name: z.string().trim().min(2).max(100),
    headline: z.string().trim().max(300).optional(),
    org: z.string().trim().max(120).optional(),
    url: httpUrl,
    handles: z.array(short(100)).max(10).optional(),
    // A name from a profile's mutuals line, or a card from LinkedIn's mutual-connections list (D52).
    mutuals: z.array(z.union([short(100), z.object({ name: short(100), headline: z.string().trim().max(300).optional(), url: httpUrl.optional(), photo: liPhotoField })])).max(50).optional(),
    // D62: the person's own LinkedIn photo, as her browser read it (a media.licdn.com url).
    photo: liPhotoField,
  }),
  closeness: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
  wantToMeet: z.boolean().optional(),
  note: z.string().trim().max(1000).optional(),
  tags: z.array(short(40)).max(20).optional(),
});
export type CrmSave = z.infer<typeof CrmSaveBody>;

// Browser Scout (D52): the visible text of one public page the user's own browser opened.
export const INGEST_TEXT_MAX = 16_000;
export const INGEST_BODY_BYTES = 128 * 1024;
export const CrmIngestBody = z.object({
  owner: CrmOwner,
  personKey: short(200),
  url: httpUrl,
  title: z.string().trim().max(500).default(""),
  text: z.string().trim().min(1).max(INGEST_TEXT_MAX),
  links: z.array(z.string().trim().max(2000)).max(200).optional(),
  photo: liPhotoField,
});

// D54: her own LinkedIn connections, read in her own browser (Sync my connections), ≤ 200 a call.
export const IMPORT_BATCH_MAX = 200;
const linkedInProfile = httpUrl.refine(u => /^https:\/\/([a-z]+\.)?linkedin\.com\/in\/[^/?#]+/i.test(u), "must be a linkedin.com/in/ profile url");
export const CrmImportBody = z.object({
  owner: CrmOwner,
  people: z.array(z.object({
    name: z.string().trim().min(2).max(100),
    headline: z.string().trim().max(300).optional(),
    url: linkedInProfile,
    photo: liPhotoField,
  }).strict()).min(1).max(IMPORT_BATCH_MAX),
  source: z.literal("linkedin"),
}).strict();
export type CrmImport = z.infer<typeof CrmImportBody>;

// The People page's inline edits (D57): each field is optional; null clears it.
export const CrmPatchBody = z.object({
  owner: CrmOwner,
  note: z.string().trim().max(1000).nullable().optional(),
  tags: z.array(short(40)).max(20).optional(),
  closeness: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
  wantToMeet: z.boolean().optional(),
  /** true: she met or contacted them now; false: clear it. */
  contacted: z.boolean().optional(),
}).strict();
export type CrmPatch = z.infer<typeof CrmPatchBody>;

export const CrmScoutBody = z.object({ owner: CrmOwner, limit: z.number().int().min(1).max(25).optional() });

export type CrmEvidence = { url: string; quote: string; at: number; via: EvidenceVia };
export type CrmNudge = { kind: NudgeKind; text: string; url: string; at: number };
export type CrmPerson = {
  personKey: string; name: string; org?: string; headline?: string; closeness?: 1 | 2 | 3; wantToMeet: boolean;
  note?: string; tags: string[]; source: string; urls: string[]; handles: string[]; firstSeen: number; lastSeen: number;
  evidence: CrmEvidence[]; nudges: CrmNudge[];
  /** Found by Smart Scout (a lead or a public connection), not yet saved by her (D53). */
  suggested?: boolean;
  /** When she last marked them met or contacted (People page, D57). */
  lastContact?: number;
  /** Their LinkedIn photo url (D62): loaded by her browser only, initials when it fails. */
  photoUrl?: string;
};

// ---- Merge (pure) ----

const union = (a: string[] = [], b: string[] = [], key: (s: string) => string = s => s.toLowerCase()) => {
  const seen = new Set<string>();
  return [...a, ...b].map(s => s.trim()).filter(s => s && !seen.has(key(s)) && seen.add(key(s)));
};
const shareWord = (a: string, b: string) => {
  const w = new Set(normName(a).split(" ").filter(Boolean));
  return normName(b).split(" ").some(x => w.has(x));
};
const fullName = (n: string) => normName(n).split(" ").length >= 2;

/**
 * The owner's row that is this person: the same profile url or handle (or the very page saved
 * before), with a shared name word; else the D43 name rule (full normName equal, orgs agree).
 * Never surname-only: a one-word name only ever matches by url or handle.
 */
export function findRow(rows: CrmRow[], p: { name: string; org?: string; urls: string[]; handles: string[] }): CrmRow | undefined {
  const pages = new Set(p.urls.map(canonicalUrl));
  const byId = rows.find(r => sameIdentity(r, { name: p.name, aliases: [], urls: p.urls, handles: p.handles })
    || (shareWord(r.name, p.name) && (r.urls ?? []).some(u => pages.has(canonicalUrl(u)))));
  if (byId) return byId;
  return fullName(p.name) ? rowFor(p, rows)[0] : undefined;
}

// A key no other row has: personKeyFor, plus a short hash of the page when that key is taken.
function freshKey(rows: CrmRow[], name: string, org: string | undefined, url: string): string {
  const base = personKeyFor({ name, org }) || "person";
  if (!rows.some(r => r.personKey === base)) return base;
  return `${base}#${createHash("sha1").update(canonicalUrl(url)).digest("hex").slice(0, 8)}`;
}

/**
 * The rows a save writes: the person (merged into their existing row when there is one) and one
 * row per new "mutual connection" name, closeness 1 (she is connected to them, as shown on the
 * page), labelled with where it came from. Closeness: omitted keeps what was known, null clears it
 * (a saved target she doesn't know yet). An existing mutual row only gains closeness 1 if it had none.
 */
export function mergeSave(ownerKey: string, rows: CrmRow[], s: CrmSave, now: number): { rows: CrmRow[]; personKey: string; merged: boolean } {
  const p = s.person;
  const prev = findRow(rows, { name: p.name, org: p.org || undefined, urls: [p.url], handles: p.handles ?? [] });
  const closeness = s.closeness === undefined ? prev?.closeness : s.closeness ?? undefined;
  const org = p.org || prev?.org, headline = p.headline || prev?.headline, note = s.note || prev?.note;
  const photoUrl = p.photo || prev?.photoUrl;
  const wantToMeet = s.wantToMeet ?? prev?.wantToMeet;
  const urls = union(prev?.urls, [p.url], canonicalUrl);
  const handles = union(prev?.handles, p.handles);
  const tags = union(prev?.tags, s.tags);
  const row: CrmRow = {
    ownerKey, personKey: prev?.personKey ?? freshKey(rows, p.name, org, p.url), name: p.name.trim(),
    source: prev?.source ?? "save", firstSeen: prev?.firstSeen ?? now, lastSeen: now,
    ...(closeness ? { closeness } : {}), ...(org ? { org } : {}), ...(headline ? { headline } : {}), ...(note ? { note } : {}),
    ...(urls.length ? { urls } : {}), ...(handles.length ? { handles } : {}), ...(tags.length ? { tags } : {}),
    ...(wantToMeet ? { wantToMeet } : {}), ...(prev?.lastContact ? { lastContact: prev.lastContact } : {}),
    ...(photoUrl ? { photoUrl } : {}),
  };
  const out: CrmRow[] = [row];
  let all = prev ? rows.map(r => (r === prev ? row : r)) : [...rows, row];
  const seen = new Set([normName(p.name)]);
  for (const raw of s.person.mutuals ?? []) {
    const m = typeof raw === "string" ? { name: raw } : raw;
    const nn = normName(m.name);
    if (!fullName(m.name) || seen.has(nn)) continue;
    seen.add(nn);
    const had = m.url ? findRow(all, { name: m.name, urls: [m.url], handles: [] }) : rowFor({ name: m.name }, all)[0];
    if (had?.closeness) continue;   // already known: nothing new to say
    const mUrls = union(had?.urls, m.url ? [m.url] : [], canonicalUrl);
    const mHeadline = had?.headline ?? m.headline;
    const mPhoto = ("photo" in m ? m.photo : undefined) || had?.photoUrl;
    const mutual: CrmRow = had
      ? { ...had, suggested: undefined, closeness: 1, note: had.note ?? mutualNote(p.name), lastSeen: now, ...(mUrls.length ? { urls: mUrls } : {}), ...(mHeadline ? { headline: mHeadline } : {}), ...(mPhoto ? { photoUrl: mPhoto } : {}) }
      : { ownerKey, personKey: freshKey(all, m.name, undefined, m.url ?? p.url), name: m.name.trim(), closeness: 1, note: mutualNote(p.name), source: "save", firstSeen: now, lastSeen: now,
          ...(mUrls.length ? { urls: mUrls } : {}), ...(m.headline ? { headline: m.headline } : {}), ...(mPhoto ? { photoUrl: mPhoto } : {}) };
    out.push(mutual);
    all = had ? all.map(r => (r === had ? mutual : r)) : [...all, mutual];
  }
  return { rows: out, personKey: row.personKey, merged: !!prev };
}

export const mutualNote = (name: string) => `mutual connection shown on ${name}'s page`;

// ---- Her LinkedIn connections (D54) ----

export const LINKEDIN_NOTE = "your LinkedIn connection";
/** Connection rows are capped on their own (lib/db.ts TRIM_LINKEDIN), well above a 500-connection session. */
export const MAX_LINKEDIN = 5_000;

/**
 * The rows an import writes: each connection merged into the row that is them (profile url first,
 * then the full-name rule; never surname-only, findRow), closeness 1 unless she already said more,
 * labelled "your LinkedIn connection". A row Smart Scout only suggested becomes hers. New rows
 * are source "linkedin". Pure.
 */
export function mergeImport(ownerKey: string, rows: CrmRow[], people: { name: string; headline?: string; url: string; photo?: string }[], now: number):
  { rows: CrmRow[]; added: number; merged: number } {
  let all = [...rows];
  const out = new Map<string, CrmRow>();
  let added = 0, merged = 0;
  for (const p of people) {
    const name = p.name.trim();
    const prev = findRow(all, { name, urls: [p.url], handles: [] });
    const urls = union(prev?.urls, [p.url], canonicalUrl);
    const headline = prev?.headline ?? p.headline;
    const photoUrl = p.photo || prev?.photoUrl;   // D62: the newest photo LinkedIn showed wins
    const row: CrmRow = prev
      ? { ...prev, suggested: undefined, closeness: prev.closeness ?? 1, note: prev.note ?? LINKEDIN_NOTE, lastSeen: now, urls, ...(headline ? { headline } : {}), ...(photoUrl ? { photoUrl } : {}) }
      : { ownerKey, personKey: freshKey(all, name, undefined, p.url), name, closeness: 1, note: LINKEDIN_NOTE, source: "linkedin",
          firstSeen: now, lastSeen: now, urls, ...(p.headline ? { headline: p.headline } : {}), ...(photoUrl ? { photoUrl } : {}) };
    if (prev) { if (!out.has(prev.personKey)) merged++; all = all.map(r => (r === prev ? row : r)); }
    else { added++; all.push(row); }
    out.set(row.personKey, row);
  }
  return { rows: [...out.values()], added, merged };
}

/** POST /api/crm/import: writes the merged rows, one receipt each labelled "linkedin" (her own data, D29). */
export function importConnections(ownerKey: string, people: CrmImport["people"], now = Date.now()): { saved: number; added: number; merged: number } {
  const r = mergeImport(ownerKey, listCrmRows(ownerKey), people, now);
  putCrmRows(r.rows, MAX_KNOWN);
  trimLinkedIn(ownerKey, MAX_LINKEDIN);
  const byUrl = new Map(people.map(p => [canonicalUrl(p.url), p]));
  const ev: EvidenceRow[] = r.rows.flatMap(row => {
    const p = (row.urls ?? []).map(u => byUrl.get(canonicalUrl(u))).find(Boolean);
    return p ? [{ ownerKey, personKey: row.personKey, url: p.url, quote: p.headline ? `${p.name} · ${p.headline} (${LINKEDIN_NOTE})` : `${p.name} (${LINKEDIN_NOTE})`, via: "linkedin" as const, at: now }] : [];
  });
  addEvidence(ev);
  graphFromConnections(ownerKey, people, now);   // D56: her 1st degree in her LinkedIn graph too
  return { saved: r.rows.length, added: r.added, merged: r.merged };
}

// ---- Storage ----

/** Save from the extension: merge, write, and keep the page as a receipt labelled "save". */
export function savePerson(ownerKey: string, s: CrmSave, now = Date.now()): { personKey: string; merged: boolean } {
  const r = mergeSave(ownerKey, listCrmRows(ownerKey), s, now);
  putCrmRows(r.rows, MAX_KNOWN);
  const quote = s.person.headline ? `${s.person.name} · ${s.person.headline}` : s.person.name;
  addEvidence([{ ownerKey, personKey: r.personKey, url: s.person.url, quote, via: "save", at: now }]);
  return { personKey: r.personKey, merged: r.merged };
}

/**
 * Applies the People page's edits to one row (pure). A closeness or a "met" makes an agent's
 * suggestion hers (D53: she confirmed them); tags are replaced as given (deduplicated).
 */
export function patchRow(row: CrmRow, p: Omit<CrmPatch, "owner">, now: number): CrmRow {
  const next: CrmRow = { ...row };
  if (p.note !== undefined) { if (p.note) next.note = p.note; else delete next.note; }
  if (p.tags !== undefined) { const t = union([], p.tags); if (t.length) next.tags = t; else delete next.tags; }
  if (p.closeness !== undefined) { if (p.closeness) next.closeness = p.closeness; else delete next.closeness; }
  if (p.wantToMeet !== undefined) { if (p.wantToMeet) next.wantToMeet = true; else delete next.wantToMeet; }
  if (p.contacted !== undefined) { if (p.contacted) next.lastContact = now; else delete next.lastContact; }
  if (p.closeness || p.contacted || p.wantToMeet) delete next.suggested;
  return next;
}

/** PATCH /api/crm/people/:personKey: the edited person, or undefined when she has no such row. */
export function updatePerson(ownerKey: string, personKey: string, p: Omit<CrmPatch, "owner">, now = Date.now()): CrmPerson | undefined {
  const row = listCrmRows(ownerKey).find(r => r.personKey === personKey);
  if (!row) return undefined;
  putCrmRows([patchRow(row, p, now)], MAX_KNOWN);
  return listPeople(ownerKey).find(x => x.personKey === personKey);
}

/** Everyone in this owner's CRM with their receipts and nudges, newest first. */
export function listPeople(ownerKey: string): CrmPerson[] {
  const ev = group(listEvidence(ownerKey)), nu = group(listNudges(ownerKey));
  return listCrmRows(ownerKey).map(r => ({
    personKey: r.personKey, name: r.name, wantToMeet: !!r.wantToMeet, tags: r.tags ?? [], source: r.source,
    urls: r.urls ?? [], handles: r.handles ?? [], firstSeen: r.firstSeen, lastSeen: r.lastSeen,
    ...(r.org ? { org: r.org } : {}), ...(r.headline ? { headline: r.headline } : {}),
    ...(r.closeness ? { closeness: r.closeness } : {}), ...(r.note ? { note: r.note } : {}), ...(r.suggested ? { suggested: true } : {}),
    ...(r.lastContact ? { lastContact: r.lastContact } : {}), ...(r.photoUrl ? { photoUrl: r.photoUrl } : {}),
    evidence: (ev.get(r.personKey) ?? []).map(e => ({ url: e.url, quote: e.quote, at: e.at, via: e.via })),
    nudges: (nu.get(r.personKey) ?? []).map(n => ({ kind: n.kind, text: n.text, url: n.url, at: n.at })),
  }));
}

function group<T extends { personKey: string }>(xs: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) (m.get(x.personKey) ?? m.set(x.personKey, []).get(x.personKey)!).push(x);
  return m;
}

/** Forgets one person (row, receipts, nudges), or the owner's whole CRM. Returns the rows deleted. */
export function forgetPeople(ownerKey: string, personKey?: string): number {
  deleteCrmExtras(ownerKey, personKey);
  if (personKey === undefined) forgetGraph(ownerKey);   // "forget everyone" forgets her LinkedIn graph too (D56)
  return deleteKnown(ownerKey, personKey);
}

// ---- Runs: saved targets (D51) ----

const STOP = new Set(("about also with from that this they their them into your yours have been more than what when where which who " +
  "want wants need needs looking help work works working team teams head lead manager senior junior company companies").split(" "));
const tokens = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)
  .map(w => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w)).filter(w => w.length >= 3 && !STOP.has(w)));

export const MAX_SAVED_TARGETS = 2;

/**
 * Saved "want to meet" people whose org, headline or tags share a word with the goal or the
 * spec (roles, orgs, org types), best overlap first, at most 2: step 2 adds them to
 * spec.namedTargets so step 3 searches them. Nothing when memory is off.
 */
export function savedTargets(ownerKey: string | undefined, goalText: string[]): { name: string; org?: string; why: string }[] {
  if (!ownerKey || !memoryOn()) return [];
  return savedTargetsFrom(listCrmRows(ownerKey), goalText);
}

export function savedTargetsFrom(rows: CrmRow[], goalText: string[]): { name: string; org?: string; why: string }[] {
  const goal = tokens(goalText.join(" "));
  return rows
    .filter(r => r.wantToMeet && !r.suggested && fullName(r.name))   // an agent's lead waits for her Save (D53)
    .map(r => ({ r, n: [...tokens([r.org ?? "", r.headline ?? "", ...(r.tags ?? [])].join(" "))].filter(w => goal.has(w)).length }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n || b.r.lastSeen - a.r.lastSeen || a.r.personKey.localeCompare(b.r.personKey))
    .slice(0, MAX_SAVED_TARGETS)
    .map(({ r }) => ({ name: r.name, ...(r.org ? { org: r.org } : {}), why: "You saved them as someone you want to meet" }));
}
