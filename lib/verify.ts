// Quote verification (dev/docs/05-pipeline.md § Quote verification). The product's central
// promise: every edge and every org-ring entry passes these checks before it's stored,
// emitted or shown. Pure: no network, database or Next imports. Behaviour is exactly as
// specified; the eval (#25) re-runs these checks on every edge.
import { handleFromUrl } from "./handles";
import { parseLinkedInTitle } from "./linkedin";
import { normHandle, normOrg } from "./people";
import type { AuthorMatch, RejectedEdge } from "./types";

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

// The shortest quote verifyQuote and acceptEdge will check, in normalised characters.
export const MIN_QUOTE = 20;

export function verifyQuote(quote: string, pageText: string):
  { ok: boolean; how: "exact" | "fuzzy" | "none"; at?: number } {
  const q = norm(quote), p = norm(pageText);
  if (q.length < MIN_QUOTE) return { ok: false, how: "none" };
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

/**
 * Smart Scout's single-person check (D53): the quote is on the page and the person is named in
 * full (findName's forms, never a bare surname) within MAX_DISTANCE of it. The one-person
 * counterpart of acceptEdge, for a role, a post or a lead.
 */
export function nameNearQuote(name: string, quote: string, pageText: string):
  { ok: true; at: number } | { ok: false; reason: "quote_too_short" | "quote_not_found" | "name_missing" | "names_far_from_quote" } {
  if (norm(quote).length < MIN_QUOTE) return { ok: false, reason: "quote_too_short" };
  const v = verifyQuote(quote, pageText);
  if (!v.ok) return { ok: false, reason: "quote_not_found" };
  const at = findName(name, [], pageText, v.at);
  if (at < 0) return { ok: false, reason: "name_missing" };
  if (Math.abs(at - v.at!) > MAX_DISTANCE) return { ok: false, reason: "names_far_from_quote" };
  return { ok: true, at: v.at! };
}

export type NameRef = { name: string; aliases: string[] };

const MAX_DISTANCE = 600;

/**
 * The edge check. `author` is set only when `pageAuthorMatch` showed that `a` wrote the page
 * (D42); without it the rule is exactly the 05 one. With it, a quote that fails only because
 * `a`'s name is missing or far may still pass if it is `a` speaking in the first person ("I",
 * "my", "me", "we") and names `b` inside the quote itself.
 */
export function acceptEdge(quote: string, a: NameRef, b: NameRef, pageText: string, author?: AuthorMatch | null):
  { ok: true; at: number; authorMatch?: AuthorMatch } | { ok: false; reason: RejectedEdge["reason"] } {
  if (norm(a.name) === norm(b.name)) return { ok: false, reason: "self_edge" };
  if (norm(quote).length < MIN_QUOTE) return { ok: false, reason: "quote_too_short" };
  const v = verifyQuote(quote, pageText);
  if (!v.ok) return { ok: false, reason: "quote_not_found" };
  const pa = findName(a.name, a.aliases, pageText, v.at);
  const pb = findName(b.name, b.aliases, pageText, v.at);
  const far = (x: number) => Math.abs(x - v.at!) > MAX_DISTANCE;
  const reason = pa < 0 || pb < 0 ? "name_missing" as const : far(pa) || far(pb) ? "names_far_from_quote" as const : null;
  if (!reason) return { ok: true, at: v.at! };
  // D42: only a's side may be stood in for by the pronoun; b must be named in the quote itself.
  if (author && (pa < 0 || far(pa)) && firstPersonByAuthor(quote) && findName(b.name, b.aliases, quote) >= 0) {
    return { ok: true, at: v.at!, authorMatch: author };
  }
  return { ok: false, reason };
}

// ---- Short quotes, widened to the page's own sentence (05 § Quote verification) ----

export type Span = { at: number; end: number };

export const WIDEN_MAX = 320;
// "Dr." / "St." / an initial is not a sentence end.
const ABBREV = /(?:^|[^a-z])(?:dr|mr|mrs|ms|mx|prof|st|jr|sr|vs|etc|inc|ltd|co|no|fig|e\.g|i\.e|[a-z])\.$/i;

/** Sentence spans of the page text, original characters, split at . ! ? (plus closing quotes) or a newline. */
export function sentenceSpans(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length, trail = raw.length - raw.trimEnd().length;
    if (raw.trim()) out.push({ at: start + lead, end: end - trail });
    start = end;
  };
  for (const m of text.matchAll(/[.!?]+["'”’)\]]*(?=\s)|\n+/g)) {
    if (m[0][0] !== "\n" && ABBREV.test(text.slice(Math.max(start, m.index! - 6), m.index! + 1))) continue;
    push(m.index! + m[0].length);
  }
  push(text.length);
  return out;
}

/**
 * A model quote under MIN_QUOTE ("Sinan Deriş") widened to the page's own words: the shortest run
 * of whole sentences that contains the fragment verbatim (after norm), names every one of `ends`
 * in full (findName, D35: never a bare surname) and is at most WIDEN_MAX characters. Null when no
 * such run exists, or the fragment is a single word. `acrossLines` lets the run span line breaks
 * (a roster, one name per line); without it the run stays inside one line or paragraph. The
 * caller still runs the unchanged acceptEdge / orgEvidenceOk on what this returns: it only picks
 * which page text to check, never whether it passes.
 */
export function widenQuote(fragment: string, pageText: string, ends: NameRef[], o: { acrossLines?: boolean } = {}): string | null {
  const f = norm(fragment);
  if (tok(f).length < 2 || !norm(pageText).includes(f)) return null;
  const spans = sentenceSpans(pageText);
  let best: string | null = null;
  for (let i = 0; i < spans.length; i++) {
    for (let k = i; k < spans.length; k++) {
      if (k > i && !o.acrossLines && pageText.slice(spans[k - 1].end, spans[k].at).includes("\n")) break;
      const run = pageText.slice(spans[i].at, spans[k].end).replace(/\s+/g, " ").trim();
      if (run.length > WIDEN_MAX || (best && run.length >= best.length)) break;
      if (norm(run).includes(f) && ends.every(e => findName(e.name, e.aliases, run) >= 0)) { best = run; break; }
    }
  }
  return best;
}

// ---- D42: the author's own page ----

const FIRST_PERSON = new Set(["i", "me", "my", "we", "i'm", "i've", "i'd", "i'll", "we're", "we've", "we'll"]);

/**
 * The quote is the page's author speaking: a first-person word, and nobody else's voice in it.
 * A quoted speaker ('"I loved working with Ruwan," says Jane') is someone else's "I".
 */
export function firstPersonByAuthor(quote: string): boolean {
  const q = norm(quote);
  if (q.includes('"') || /(^|[^a-z])(says|said)([^a-z]|$)/.test(q)) return false;
  return tok(q).some(t => FIRST_PERSON.has(t));
}

export type AuthorRef = NameRef & { handles: string[]; urls?: string[] };

// Team, people and about pages speak for an org, not a person; listing and search pages for nobody.
const TEAM_PATH = /^(team|our-?team|the-?team|people|our-?people|staff|about|about-?us|company|leadership|who-?we-?are|members|lab-?members|directory|faculty|contributors|authors|speakers|hosts|guests)(\.html?|\.php)?$/;
// A title part that is only one of these words ("Our team | Glow Recipe", "Company - Tiller"):
// a post titled "Thank you to the team at …" is not a team page.
const TEAM_TITLE = /^(?:meet )?(?:our |the )?(team|people|staff|leadership|lab members|members|about|about us|company|directory|faculty|who we are)$/;
const LISTING_PATH = /^(search|tag|tags|topic|topics|category|categories|hashtag|explore|lists?)$/;

/** A team, people, staff, about or directory page (by its path or title). */
export function isTeamPage(page: { url: string; title?: string }): boolean {
  const segs = pathSegments(page.url);
  if (segs.some(s => TEAM_PATH.test(s))) return true;
  return norm(page.title ?? "").split(/\s+[|:\-·•]\s+|\s*[|·•]\s*/).some(part => TEAM_TITLE.test(part.trim()));
}

function pathSegments(url: string): string[] {
  try { return new URL(url).pathname.toLowerCase().split("/").filter(Boolean); } catch { return []; }
}

function hostOfUrl(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^(www|m|mobile)\./, ""); } catch { return ""; }
}

/** The handle a URL belongs to: a LinkedIn profile or post slug, a social profile, a blog subdomain. */
export function urlHandle(url: string): string | null {
  const host = hostOfUrl(url);
  const segs = pathSegments(url);
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
    if (segs[0] === "in" && segs[1]) return segs[1];
    if (segs[0] === "posts" && segs[1]?.includes("_")) return segs[1].split("_")[0];
    return null;
  }
  // Blog and newsletter subdomains: anthonylwolf.medium.com, freakingcoolindies.kit.com (D42 follow-up).
  const sub = host.match(/^([a-z0-9-]+)\.(medium\.com|kit\.com|ck\.page|beehiiv\.com|substack\.com)$/);
  if (sub && sub[1] !== "www") return sub[1];
  if (host === "medium.com" && segs[0]?.startsWith("@")) return segs[0].slice(1);
  if (host === "bsky.app" && segs[0] === "profile" && segs[1]) return segs[1].replace(/\.bsky\.social$/, "");
  const h = handleFromUrl(url);
  return h ? normHandle(h) : null;
}

// A LinkedIn slug in the person's own urls counts as their handle only if it is spelled from
// their name ("marnone", "mike-arnone-4b2a1"): a url where someone else's profile mentioned
// them (Ruwan, found on linkedin.com/in/marnone) must not make "marnone" Ruwan's handle.
function slugFitsName(slug: string, name: string): boolean {
  const parts = norm(name).split(" ").map(w => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  if (parts.length < 2) return false;
  const first = parts[0], last = parts.at(-1)!;
  const s = slug.toLowerCase().replace(/-[0-9a-f]{4,}$/, "").replace(/[^a-z0-9]/g, "");
  return [first + last, last + first, first[0] + last, first + last[0], parts.join("")].includes(s);
}

// The page's own URL handle (a blog subdomain, a social profile, a LinkedIn slug) or a personal
// domain spelled from the person's full name: "anthonylwolf.medium.com" and "anthonywolfwriter.com"
// for Anthony L. Wolf, "linkedin.com/posts/zachary-letter-0769b893_…" for Zachary Letter. Only
// the full name, joined (D35): never "awolf", "anthony" or "wolf" alone (D42 follow-up).
function urlSpellsName(url: string, name: string): boolean {
  const parts = norm(name).split(" ").map(w => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  if (parts.length < 2) return false;
  const forms = [...new Set([parts[0] + parts.at(-1)!, parts.at(-1)! + parts[0], parts.join("")])].filter(f => f.length >= 6);
  const h = urlHandle(url);
  if (h) return forms.includes(h.replace(/-[0-9a-f]{4,}$/, "").replace(/[^a-z0-9]/g, ""));
  const label = personalDomainLabel(url);
  return !!label && forms.some(f => label.startsWith(f));
}

// The name part of a plain domain ("anthonywolfwriter" in anthonywolfwriter.com, ".co.uk" too),
// or "" for a subdomain of someone else's site.
function personalDomainLabel(url: string): string {
  const labels = hostOfUrl(url).split(".");
  const n = labels.length === 3 && /^(co|com|org|net|ac)$/.test(labels[1]) ? 3 : 2;
  return labels.length === n ? labels[0].replace(/[^a-z0-9]/g, "") : "";
}

function knownHandles(who: AuthorRef): Set<string> {
  const out = new Set(who.handles.map(normHandle).filter(h => h.length >= 3));
  for (const u of who.urls ?? []) {
    const segs = pathSegments(u);
    if (!/(^|\.)linkedin\.com$/.test(hostOfUrl(u)) || segs[0] !== "in" || !segs[1]) continue;
    if (slugFitsName(segs[1], who.name)) out.add(segs[1]);
  }
  return out;
}

// The forms of the full name a byline may use (D35: never a bare surname or first name).
function fullNameForms(who: NameRef): string[] {
  const forms = [who.name, ...who.aliases.filter(a => !a.startsWith("@") && a.trim().includes(" "))].map(norm);
  return [...new Set([...forms, ...nameForms(norm(who.name))])].filter(f => f.includes(" "));
}

const BYLINE_END = String.raw`(?=\s*(?:$|[|·•,:;()\-]|on\s))`;

function bylineMatches(who: NameRef, page: { url: string; title?: string; text: string }): boolean {
  const forms = fullNameForms(who);
  if (!forms.length) return false;
  const title = norm(page.title ?? "");
  const host = hostOfUrl(page.url);
  const segs = pathSegments(page.url);
  const any = (re: (f: string) => RegExp, s: string) => forms.some(f => re(escapeRe(f)).test(s));
  // "… | by Anthony L. Wolf | Medium", "Interview by Jane Doe"
  if (any(f => new RegExp(`(^|[^a-z0-9])by ${f}${BYLINE_END}`), title)) return true;
  if (host === "linkedin.com") {
    // A profile result's title names its owner ("Mike Arnone - Freaking Cool Indies | LinkedIn").
    if (segs[0] === "in") {
      const li = parseLinkedInTitle(page.title ?? "", page.url);
      return !!li && forms.includes(norm(li.name));
    }
    // A post result: "Emma Wesel on LinkedIn: …", "Emma Wesel's Post", "… | Emma Wesel".
    if (segs[0] === "posts" || segs[0] === "pulse") {
      const t = title.replace(/\s*[|\-]\s*linkedin\s*$/, "");
      return any(f => new RegExp(`^${f}(?: on linkedin|'s post)`), t) || any(f => new RegExp(`[|] ${f}$`), t);
    }
    return false;
  }
  return textByline(who, page.text);
}

// A date line under a byline: "June 2, 2026", "Jan 9, 2023", "2026-06-02", "5 min read".
const DATE_LINE = /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]* \d{4}|\d{4}-\d{2}-\d{2}|\d+ min read)\b/;

/**
 * The opening lines of the text name `who` as the author: a "By Jane Doe" line, or a line that is
 * only the full name followed by a date line ("Mike Arnone" / "June 2, 2026", as Kit, Substack and
 * Medium print a post's byline). Text only, so the eval re-derives it from the cached page.
 */
export function textByline(who: NameRef, text: string): boolean {
  const forms = fullNameForms(who);
  if (!forms.length) return false;
  const head = text.split(/\r?\n/).map(norm).filter(Boolean).slice(0, 6);
  const any = (re: (f: string) => RegExp, s: string) => forms.some(f => re(escapeRe(f)).test(s));
  if (head.some(l => any(f => new RegExp(`^by ${f}${BYLINE_END}`), l))) return true;
  return head.some((l, i) => forms.includes(l) && DATE_LINE.test(head[i + 1] ?? ""));
}

/**
 * D42: is `who` the author of this page? "handle" when the URL belongs to one of their known
 * handles (a LinkedIn profile or post slug, a social profile, a blog subdomain); "byline" when
 * the title, an opening "By …" line or an opening name-then-date line names them in full;
 * "handle" again when the URL's handle or a personal domain is spelled from their full name. Never for team, people, about or
 * directory pages (they speak for an org) or for listing and search pages. Pure and
 * deterministic: the eval recomputes it from the cached page.
 */
export function pageAuthorMatch(page: { url: string; title?: string; text: string }, who: AuthorRef): AuthorMatch | null {
  if (isTeamPage(page) || pathSegments(page.url).some(s => LISTING_PATH.test(s))) return null;
  const h = urlHandle(page.url);
  if (h && h.length >= 3 && knownHandles(who).has(h)) return "handle";
  if (bylineMatches(who, page)) return "byline";
  return urlSpellsName(page.url, who.name) ? "handle" : null;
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

// ---- Why a link was thrown out (05 § Quote verification → Rejection detail) ----

/** The short code label, used when nothing better fits. */
export const REJECT_LABEL: Record<RejectedEdge["reason"], string> = {
  quote_not_found: "quote not on the page",
  name_missing: "a name isn't on the page near the quote",
  names_far_from_quote: "names too far from the quote",
  self_edge: "same person twice",
  quote_too_short: "quote too short",
  target_no_org: "no org to tell them from namesakes",
  not_about_a: "the page doesn't mention your org, handle or links",
};

const MAX_DETAIL_WORDS = 20;

/**
 * A plain-English reason for one rejection, at most ~20 words, for the honesty counter and the
 * Text StanLead reply. Pure and deterministic (no model calls). `pageText` is the page's text (the
 * whole page, so a far name can be measured); `a` and `b` are the two ends as the check saw them,
 * either may be missing (the org ring checks one person). Falls back to `REJECT_LABEL`.
 */
export function explainReject(reason: RejectedEdge["reason"], quote: string, pageText?: string | null,
  a?: NameRef | null, b?: NameRef | null): string {
  const out = explainOne(reason, quote, pageText ?? "", a ?? null, b ?? null);
  return out && out.split(/\s+/).length <= MAX_DETAIL_WORDS ? out : REJECT_LABEL[reason];
}

function explainOne(reason: RejectedEdge["reason"], quote: string, page: string, a: NameRef | null, b: NameRef | null): string | null {
  switch (reason) {
    case "quote_too_short": return "the quote is too short to check (under 20 characters)";
    case "self_edge": return "both ends are the same person";
    case "not_about_a": return "the page doesn't mention your org, handle or links";
    case "target_no_org": return b ? `no org on the page to tell ${b.name} from namesakes` : null;
    case "quote_not_found": return page ? "that sentence isn't on the page" : null;
    case "name_missing":
    case "names_far_from_quote": {
      if (!page) return null;
      const v = verifyQuote(quote, page);
      if (!v.ok) return null;
      const ends = [a, b].filter((x): x is NameRef => !!x?.name.trim());
      for (const who of ends) {
        if (findName(who.name, who.aliases, page, v.at) >= 0) continue;
        const spelled = nearSpelling(who.name, page, v.at!);
        if (spelled) return `the page spells the name '${spelled.text}', not ${spelled.not}; we don't guess`;
      }
      for (const who of ends) {
        if (findName(who.name, who.aliases, page, v.at) < 0) return `the page never names ${who.name}`;
      }
      for (const who of ends) {
        const at = findName(who.name, who.aliases, page, v.at);
        const d = Math.abs(at - v.at!);
        if (d > MAX_DISTANCE) return `the page names ${who.name}, but ${Math.round(d / 10) * 10} characters away from the quote`;
      }
      // Both on the page and near: the quote itself never names one of them (a roster line).
      const missing = ends.find(who => findName(who.name, who.aliases, quote) < 0);
      return missing ? `the quote never names ${missing.name}` : null;
    }
  }
}

// Edits allowed per name token: none for 1-3 letters, 1 for 4-5, 2 from 6 ("Nushka" for "Nuschke").
const slack = (t: string) => Math.min(2, Math.floor(t.length / 3));

/**
 * The run of page words closest to the full name, each word within `slack` edits of the name's
 * word and at least one edit in all, nearest the quote on ties. `text` is how the page writes it;
 * `not` the name's words the page spells differently.
 */
export function nearSpelling(name: string, pageText: string, near = 0): { text: string; not: string } | null {
  const nameRaw = name.trim().split(/\s+/).filter(w => tok(norm(w)).length);
  const want = nameRaw.map(w => tok(norm(w)).join(""));
  if (want.length < 2) return null;
  const words = [...pageText.matchAll(/[\p{L}\p{N}'’.]+/gu)]
    .map(m => ({ raw: m[0].replace(/^[.']+|[.']+$/g, ""), at: m.index! }))
    .filter(w => w.raw);
  const nearAt = (i: number) => norm(pageText.slice(0, words[i].at)).length;
  let best: { cost: number; i: number; dist: number } | null = null;
  for (let i = 0; i + want.length <= words.length; i++) {
    let cost = 0;
    for (let k = 0; k < want.length && cost >= 0; k++) {
      const got = tok(norm(words[i + k].raw)).join("");
      const d = editDistance(got, want[k]);
      cost = d <= slack(want[k]) ? cost + d : -1;
    }
    if (cost <= 0) continue;
    const dist = Math.abs(nearAt(i) - near);
    if (!best || cost < best.cost || (cost === best.cost && dist < best.dist)) best = { cost, i, dist };
  }
  if (!best) return null;
  const got = words.slice(best.i, best.i + want.length);
  const not = nameRaw.filter((_, k) => tok(norm(got[k].raw)).join("") !== want[k]);
  return { text: got.map(w => w.raw).join(" "), not: not.join(" ") };
}

export function editDistance(s: string, t: string): number {
  if (s === t) return 0;
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[t.length];
}
