// One person, several links, one network (D57). The web app keys her by the link she typed
// (web:github.com/itsmarsss), the extension by the link its setup has (web:linkedin.com/in/…), so
// one founder's CRM was split across two owners. Linking a second identity records an alias
// (owner_aliases) that every owner key resolves through (lib/memory.ts ownerKeyForClaim), and
// merges what was stored under it into her canonical key. Still a claim, not a login (#119).
import {
  addEvidence, canonicalOwner, db, listAliases, listCrmRows, listEvidence, listNudges, addNudge, moveLiGraph, putAlias, putCrmRows,
  deleteCrmExtras, deleteKnown, trimLinkedIn, type CrmRow,
} from "./db";
import { findRow, MAX_LINKEDIN } from "./crm";
import { sameNameRelatedOrg } from "./crm-agent";
import { claimKey, MAX_KNOWN } from "./memory";
import { canonicalUrl } from "./search";

const union = (a: string[] = [], b: string[] = [], key: (s: string) => string = s => s.toLowerCase()) => {
  const seen = new Set<string>();
  return [...a, ...b].filter(s => s && !seen.has(key(s)) && seen.add(key(s)));
};

/**
 * One row from two rows that are the same person (pure). `keep` names the row (its key and, where
 * both have one, its org, headline and note); the closest closeness wins, lists are unioned, a
 * "want to meet" from either side stays, and the row stays a suggestion only if both were.
 */
export function mergeRows(keep: CrmRow, other: CrmRow): CrmRow {
  const closeness = Math.max(keep.closeness ?? 0, other.closeness ?? 0);
  const urls = union(keep.urls, other.urls, canonicalUrl), handles = union(keep.handles, other.handles), tags = union(keep.tags, other.tags);
  const org = keep.org ?? other.org, headline = keep.headline ?? other.headline, note = keep.note ?? other.note;
  const lastContact = Math.max(keep.lastContact ?? 0, other.lastContact ?? 0);
  const suggested = !!keep.suggested && !!other.suggested;
  // D62: the newer row's photo when it has one, else whichever there is.
  const photoUrl = other.lastSeen > keep.lastSeen ? other.photoUrl ?? keep.photoUrl : keep.photoUrl ?? other.photoUrl;
  return {
    ownerKey: keep.ownerKey, personKey: keep.personKey, name: keep.name,
    source: keep.suggested && !other.suggested ? other.source : keep.source,
    firstSeen: Math.min(keep.firstSeen, other.firstSeen), lastSeen: Math.max(keep.lastSeen, other.lastSeen),
    ...(closeness ? { closeness: closeness as 1 | 2 | 3 } : {}), ...(org ? { org } : {}), ...(headline ? { headline } : {}), ...(note ? { note } : {}),
    ...(urls.length ? { urls } : {}), ...(handles.length ? { handles } : {}), ...(tags.length ? { tags } : {}),
    ...(keep.wantToMeet || other.wantToMeet ? { wantToMeet: true } : {}), ...(lastContact ? { lastContact } : {}),
    ...(suggested ? { suggested: true } : {}), ...(photoUrl ? { photoUrl } : {}),
  };
}

/**
 * Where each of `from`'s rows goes in `into` (pure): merged into the row that is the same person
 * (findRow: url or handle first, then the full-name rule; then a full name whose orgs share a
 * distinctive word, as Smart Scout matches leads), or added under a key `into` doesn't use.
 * Returns the rows to write and each old person key's new key.
 */
export function planMerge(to: string, into: CrmRow[], from: CrmRow[]): { rows: CrmRow[]; keys: Map<string, string> } {
  let all = [...into];
  const out = new Map<string, CrmRow>();
  const keys = new Map<string, string>();
  for (const r of from) {
    const prev = findRow(all, { name: r.name, ...(r.org ? { org: r.org } : {}), urls: r.urls ?? [], handles: r.handles ?? [] }) ?? sameNameRelatedOrg(all, r.name, r.org);
    if (prev) {
      const row = mergeRows(prev, { ...r, ownerKey: to });
      all = all.map(x => (x === prev ? row : x));
      out.set(row.personKey, row);
      keys.set(r.personKey, row.personKey);
      continue;
    }
    let key = r.personKey;
    for (let n = 2; all.some(x => x.personKey === key); n++) key = `${r.personKey}#${n}`;
    const row = { ...r, ownerKey: to, personKey: key };
    all.push(row);
    out.set(key, row);
    keys.set(r.personKey, key);
  }
  return { rows: [...out.values()], keys };
}

/** Moves everything stored under `from` into `to`: CRM rows merged, receipts and nudges re-keyed, her LinkedIn graph. Idempotent. */
export function mergeOwnerData(from: string, to: string): { people: number } {
  if (from === to) return { people: 0 };
  const rows = listCrmRows(from);
  const ev = listEvidence(from), nu = listNudges(from);
  const plan = planMerge(to, listCrmRows(to), rows);
  db().transaction(() => {
    putCrmRows(plan.rows, MAX_KNOWN);
    trimLinkedIn(to, MAX_LINKEDIN);
    addEvidence(ev.map(e => ({ ...e, ownerKey: to, personKey: plan.keys.get(e.personKey) ?? e.personKey })));
    for (const n of nu) addNudge({ ...n, ownerKey: to, personKey: plan.keys.get(n.personKey) ?? n.personKey });
    deleteCrmExtras(from);
    deleteKnown(from);
    moveLiGraph(from, to);
  })();
  return { people: rows.length };
}

export type LinkResult = { ok: true; canonical: string; alias: string; merged: number } | { ok: false; error: string };

/**
 * "This link is also me": `aliasClaim`'s key becomes an alias of `ownerClaim`'s canonical key and
 * its data moves there. Linking the same pair again only moves anything written since (no-op).
 */
export function linkOwner(ownerClaim: string, aliasClaim: string, now = Date.now()): LinkResult {
  const own = claimKey(ownerClaim), other = claimKey(aliasClaim);
  if (!own || !other) return { ok: false, error: "Send two links (https://…), emails or phone numbers" };
  const canonical = canonicalOwner(own);
  if (other === canonical) return { ok: false, error: "That's already the link this network is keyed by" };
  // The other link may already be linked elsewhere, or have aliases of its own: they all follow it.
  const was = canonicalOwner(other);
  const keys = was === canonical ? [other] : [...new Set([other, was, ...listAliases(was).map(a => a.alias)])];
  db().transaction(() => { for (const k of keys) putAlias(k, canonical, now); })();
  let merged = 0;
  for (const k of keys) merged += mergeOwnerData(k, canonical).people;
  return { ok: true, canonical, alias: other, merged };
}

/** The links that are this owner: her canonical key and every alias. */
export function identities(ownerKey: string): { canonical: string; aliases: string[] } {
  const canonical = canonicalOwner(ownerKey);
  return { canonical, aliases: listAliases(canonical).map(a => a.alias) };
}

/**
 * Makes `key` the canonical key of its network (D65: a phone that just signed in). When a claim
 * had made it an alias of another key, that key and all its aliases become aliases of `key` and
 * the network's data moves to it. A no-op when it already is canonical.
 */
export function makeCanonical(key: string, now = Date.now()): { merged: number } {
  const was = canonicalOwner(key);
  if (was === key) return { merged: 0 };
  putAlias(was, key, now);
  return { merged: mergeOwnerData(was, key).people };
}
