// Quote verification (dev/docs/05-pipeline.md § Quote verification). The product's central
// promise: every edge and every org-ring entry passes these checks before it's stored,
// emitted or shown. Pure: no network, database or Next imports. Behaviour is exactly as
// specified; the eval (#25) re-runs these checks on every edge.
import { normOrg } from "./people";
import type { RejectedEdge } from "./types";

export function norm(s: string): string {
  return s
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/ /g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const tok = (s: string) => s.split(/[^a-z0-9'@]+/).filter(Boolean);

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function verifyQuote(quote: string, pageText: string):
  { ok: boolean; how: "exact" | "fuzzy" | "none"; at?: number } {
  const q = norm(quote), p = norm(pageText);
  if (q.length < 20) return { ok: false, how: "none" };
  const at = p.indexOf(q);
  if (at >= 0) return { ok: true, how: "exact", at };
  const qt = tok(q);
  const anchor = qt.reduce((a, b) => (b.length > a.length ? b : a), "");
  if (!anchor) return { ok: false, how: "none" };
  for (let i = p.indexOf(anchor); i >= 0; i = p.indexOf(anchor, i + 1)) {
    const wt = tok(p.slice(Math.max(0, i - 200), i + 200));
    let j = 0, hit = 0;
    for (const t of qt) { const k = wt.indexOf(t, j); if (k >= 0) { hit++; j = k + 1; } }
    if (hit / qt.length >= 0.9) return { ok: true, how: "fuzzy", at: i };
  }
  return { ok: false, how: "none" };
}

/** Position of the name (or an alias / handle / "F. Last" form) nearest to `near`, or -1. */
export function findName(name: string, aliases: string[], pageText: string, near = 0): number {
  const p = norm(pageText);
  const variants = [name, ...aliases].filter(Boolean).map(norm);
  variants.push(...nameForms(norm(name)));
  let best = -1;
  for (const v of variants) {
    if (!v) continue;
    const re = new RegExp(`(^|[^a-z0-9@])${escapeRe(v)}([^a-z0-9]|$)`, "g");
    for (const m of p.matchAll(re)) {
      if (best < 0 || Math.abs(m.index! - near) < Math.abs(best - near)) best = m.index!;
    }
  }
  return best;
}

// Other ways a page writes the same full name: "first last" without the middle name, and the
// initial form "f. last". A bare surname (or first name) is deliberately NOT a match (D35):
// live runs linked "Marcus Chen" to Dave Ramsey because "Chen" sat near the quote, and a page
// that names the person in full near the quote already matches without it. The cost is recall
// on prose that says "Lee booked Park" with the full names more than 600 characters away.
function nameForms(n: string): string[] {
  const parts = n.split(" ").filter(Boolean);
  if (parts.length < 2) return [];
  const first = parts[0], last = parts.at(-1)!;
  const out: string[] = [];
  if (parts.length > 2) out.push(`${first} ${last}`);
  if (/^[a-z]/.test(first) && last.length >= 2) out.push(`${first[0]}. ${last}`);
  return out;
}

export type NameRef = { name: string; aliases: string[] };

const MAX_DISTANCE = 600;

export function acceptEdge(quote: string, a: NameRef, b: NameRef, pageText: string):
  { ok: true; at: number } | { ok: false; reason: RejectedEdge["reason"] } {
  if (norm(a.name) === norm(b.name)) return { ok: false, reason: "self_edge" };
  if (norm(quote).length < 20) return { ok: false, reason: "quote_too_short" };
  const v = verifyQuote(quote, pageText);
  if (!v.ok) return { ok: false, reason: "quote_not_found" };
  const pa = findName(a.name, a.aliases, pageText, v.at);
  const pb = findName(b.name, b.aliases, pageText, v.at);
  if (pa < 0 || pb < 0) return { ok: false, reason: "name_missing" };
  if (Math.abs(pa - v.at!) > MAX_DISTANCE || Math.abs(pb - v.at!) > MAX_DISTANCE) return { ok: false, reason: "names_far_from_quote" };
  return { ok: true, at: v.at! };
}

// The org-ring rule (05 § Step 4 → Per extracted person): the quote is on the page, the
// person's name is within 600 characters of it, and so is a token of the org's name.
export function orgEvidenceOk(quote: string, person: NameRef, orgName: string, pageText: string): boolean {
  const v = verifyQuote(quote, pageText);
  if (!v.ok) return false;
  const pp = findName(person.name, person.aliases, pageText, v.at);
  if (pp < 0 || Math.abs(pp - v.at!) > MAX_DISTANCE) return false;
  const words = tok(normOrg(orgName));
  const tokens = words.filter(t => t.length >= 3).length ? words.filter(t => t.length >= 3) : words;
  const po = nearest(tokens, norm(pageText), v.at!);
  return po >= 0 && Math.abs(po - v.at!) <= MAX_DISTANCE;
}

// Identity check for a target's pages (D30): a page about "Rachel Aaron" counts as being about
// Rachel Aaron of BYOMA only if it names BYOMA (every org word of 3+ letters, as whole words,
// in the text, the title or the host name). Same-name pages pass acceptEdge on their own, so
// without this a namesake's co-panellist becomes a verified link to the wrong person.
export function pageNamesOrg(page: { text: string; title?: string; url?: string }, orgName: string): boolean {
  const words = tok(normOrg(orgName));
  const need = words.filter(t => t.length >= 3).length ? words.filter(t => t.length >= 3) : words;
  if (!need.length) return false;
  const hay = norm(`${page.title ?? ""}\n${page.text}`);
  if (need.every(t => new RegExp(`(^|[^a-z0-9])${escapeRe(t)}([^a-z0-9]|$)`).test(hay))) return true;
  let host = "";
  try { host = page.url ? new URL(page.url).hostname.toLowerCase().replace(/[^a-z0-9]/g, "") : ""; } catch { host = ""; }
  return !!host && host.includes(need.join(""));
}

function nearest(tokens: string[], p: string, near: number): number {
  let best = -1;
  for (const t of tokens) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(t)}([^a-z0-9]|$)`, "g");
    for (const m of p.matchAll(re)) {
      if (best < 0 || Math.abs(m.index! - near) < Math.abs(best - near)) best = m.index!;
    }
  }
  return best;
}
