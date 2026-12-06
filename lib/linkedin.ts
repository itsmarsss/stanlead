// LinkedIn search results (dev/docs/05-pipeline.md § LinkedIn search results, D17).
// Pure: we read the search result's title and snippet only, never a linkedin.com page.

// "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn"
// "Maya Lee – Glow Recipe | LinkedIn"
// "Maya Lee - Creator Partnerships at Glow Recipe | LinkedIn"
//
// Deviation from the 05 code: a bare "Name | LinkedIn" title can't be told apart from a company
// page ("Glow Recipe | LinkedIn" must be null), so it's accepted only when the optional result
// URL shows a profile (/in/). Any URL that isn't a profile returns null.
//
// Real titles also carry headlines with no org ("Name - Influencer Marketing Coordinator | Prev.
// poppi"), truncations ("Manager at ..."), a "- LinkedIn" suffix and "Prev." chains. A wrong org
// becomes a wrong target and wrong org-ring evidence, so anything that looks like a job title,
// is cut off, or is LinkedIn itself is never returned as the org.
//
// Live round 3: "Name - VP, Managing Director @ Cossette / Executive Leader / …" lost its org
// (only "at" was read), and "Rochelle Jacobs - New York City Metropolitan Area" made a location
// the org. "@" now reads like "at", " / " separates headline segments like "|", and a place
// ("… Area", "Greater …", "…, ON", "Canada") is returned as `location` (additive), never as the org.
//
// Live round 4: "Maggie Rummel - Director of Brand Marketing, cocokind" and "Karren Nguyen -
// Naturium Influencer Marketing Manager" lost their orgs (both spec example orgs) and were
// rejected as target_no_org. "Role, Org" now reads the last comma segment as the org when the
// part before it is a role and the segment isn't a credential, a place or a job area; "Org Role"
// reads the first 1-3 words as the org only when they are one of `knownOrgs` (the spec's orgs).
import { normName, normOrg } from "./people";

type Parsed = { name: string; headline?: string; org?: string; location?: string };

export function parseLinkedInTitle(title: string, url?: string, knownOrgs: string[] = []): Parsed | null {
  if (url !== undefined && !/linkedin\.com\/in\//i.test(url)) return null;
  const t = title.replace(/\s*[|·\-–—]\s*LinkedIn\b.*$/i, "").trim();
  const parts = t.split(/\s+[-–—]\s+/);
  const name = cleanName(parts[0] ?? "");
  if (!/^\S+\s+\S+/.test(name) || name.length > 60) return null;      // need at least first + last name
  if (parts.length === 1) return url !== undefined ? { name } : null;
  // A tagline after the real org ("Role at Acme - Building the future") is dropped.
  if (parts.length > 2 && isTagline(parts.at(-1)!)) return parseLinkedInTitle(parts.slice(0, -1).join(" - "), url, knownOrgs);
  // "Name - Role @ Acme - Greater Toronto Area": the place is kept aside and the rest parsed.
  if (parts.length > 2 && isLocation(parts.at(-1)!)) {
    const rest = parseLinkedInTitle(parts.slice(0, -1).join(" - "), url, knownOrgs);
    return rest && { ...rest, location: rest.location ?? parts.at(-1)!.trim() };
  }
  if (parts.length === 2) {
    const m = parts[1].match(/^(.*?)(?:\s+at\s+|\s*@\s*)(.*)$/i);
    if (m) {
      const place = locationOf(m[2]);
      if (place) return { ...result(name, m[1], undefined), location: place };
      const org = cleanOrg(m[2]);
      return result(name, !org && notAnOrg(m[2]) ? parts[1] : m[1], org);   // a too-long or sentence org stays in the headline
    }
    const [first, ...rest] = parts[1].split(SEGMENT);
    const lead = leadingOrg(first, knownOrgs) ?? commaOrg(first);
    if (lead) return result(name, lead.role, lead.org);
    const place = locationOf(rest.length ? first : parts[1]);
    if (place && !looksLikeRole(first)) return { name, location: place };
    // "Acme | Building the future": the first segment is the org when the rest is a tagline.
    const org = rest.length && rest.every(isTagline) && !looksLikeRole(first) ? cleanOrg(first)
      : looksLikeRole(parts[1]) ? undefined : cleanOrg(parts[1]);
    return org ? { name, org } : result(name, parts[1], undefined);
  }
  const org = cleanOrg(parts.at(-1)!);
  return result(name, (org ? parts.slice(1, -1) : parts.slice(1)).join(" - "), org);
}

// Headline segments: "|", "·", "•", or a spaced "/" ("@ Cossette / Executive Leader / …").
const SEGMENT = /\s*[|·•]\s*|\s+\/\s+/;

// Places LinkedIn puts where an org would go. Province and state codes only after a comma.
const REGION = "ON|BC|QC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU|AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
const LOCATION = [
  /\barea$/i,
  /^greater\s+\S/i,
  new RegExp(`,\\s*(?:${REGION})$`),
  /(?:^|,\s*)(?:canada|united states(?: of america)?|usa|united kingdom|uk|ontario|quebec|british columbia|alberta)$/i,
];
const isLocation = (s: string) => { const t = s.trim(); return !!t && LOCATION.some(re => re.test(t)); };
// The place in an org slot (first segment, Prev. chain cut), or undefined when it isn't one.
const locationOf = (raw: string) => { const s = raw.split(SEGMENT)[0].trim().replace(/[,;:]+$/, ""); return isLocation(s) ? s : undefined; };

// Live runs (Dec 5) got "marcello gortana, mba" and "Douglas Lui, CPA, CA": the credentials
// became part of the person id and findName couldn't match the page's "Marcello Gortana".
// Trailing credentials go (generational suffixes stay) and an all-lowercase name is title-cased.
const CREDENTIAL = /^(mba|cpa|ca|p\.?\s?eng|fec|icd\.d|ph\.?d|md|cfa|pmp|msc|bsc|esq\.?)$/i;

function cleanName(raw: string): string {
  let segs = raw.split(",").map(s => s.trim()).filter(Boolean);
  while (segs.length > 1 && CREDENTIAL.test(segs.at(-1)!)) segs = segs.slice(0, -1);
  const words = segs.join(", ").split(/\s+/).filter(Boolean);
  while (words.length > 2 && CREDENTIAL.test(words.at(-1)!)) words.pop();
  const name = words.join(" ");
  return /[A-Z]/.test(name) ? name : name.replace(/(^|[\s'-])([a-z])/g, (_, b: string, c: string) => b + c.toUpperCase());
}

const ROLE = /\b(manager|lead|head|director|vp|president|chief|officer|founder|co-?founder|ceo|cmo|coo|cto|coordinator|associate|specialist|consultant|strategist|analyst|editor|producer|engineer|designer|marketing|partnerships?|influencer|creator|content|social|communications|intern|assistant|senior|junior|executive|advisor|freelancer?|self-employed|student)\b/i;
const TRUNCATED = /(\.\.\.|…)$/;

// An org longer than this is a list or a note ("University of Toronto (Donnelly Centre…;
// Department of Molecular Genetics)"), and would make a 120-character person id. It's not
// returned as the org; the text stays in the headline.
const MAX_ORG = 60;

// Live run (Dec 6): "Name - Role at Building relationships to grow with Vena." made the
// tagline the org. An org candidate that reads like a sentence (ends in . ! or ?, has more than
// 5 words, or opens with a gerund and lowercase words) isn't an org; it stays in the headline.
const ABBREV_END = /(?:\b(?:inc|co|corp|ltd|llc|llp|lp|plc|gmbh|ag|sa|bv|pty|bros|intl|assn)\.|\b(?:[A-Za-z]\.){2,})$/i;
const GERUND_LEAD = /^[A-Za-z]+ing\s+[a-z]/;
// "We're Hiring" (no "!") was read as the org of "Role @ Datadog - We're Hiring" (Tim, Dec 6).
const HIRING = /^#?\s*(?:(?:we(?:'|’)?re|we\s+are|now|actively)\s+)?hiring\b|^#?\s*open\s*to\s*work\b/i;
const isTagline = (s: string) => { const t = s.trim(); return (/[.!?]$/.test(t) && !ABBREV_END.test(t)) || GERUND_LEAD.test(t) || HIRING.test(t); };
const isSentence = (s: string) => isTagline(s) || s.trim().split(/\s+/).length > 5;
const notAnOrg = (raw: string) => { const s = bareOrg(raw); return !!s && (s.length > MAX_ORG || isSentence(s)); };

const looksLikeRole = (s: string) => ROLE.test(s) || /[|·•]/.test(s) || TRUNCATED.test(s.trim());

function cleanOrg(raw: string): string | undefined {
  const s = bareOrg(raw);
  return s && s.length <= MAX_ORG && !isSentence(s) ? s : undefined;
}

function bareOrg(raw: string): string | undefined {
  const s = stripOrgNoise(raw).split(SEGMENT)[0]
    .replace(/[,;]?\s*\bprev(?:ious(?:ly)?)?\b\.?.*$/i, "")
    .trim().replace(/[,;:]+$/, "").trim();
  if (!s || TRUNCATED.test(s) || /^linkedin$/i.test(s) || ROLE.test(s)) return undefined;
  return s;
}

// Emoji, pictographs and their joiners, skin tones and variation selectors.
const PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
// A bracketed note that only says they're hiring: "HubSpot (we're hiring!)".
const HIRING_NOTE = /\s*[([][^()[\]]*\bhiring\b[^()[\]]*[)\]]/gi;

/**
 * An org as a headline writes it, without the decoration (Tim, Dec 6): "Datadog 🐶" was stored
 * as Roksana's org and quoted into every orbit search around her. Emoji go, a "(we're hiring!)"
 * note goes, and a " - We're Hiring!" / " | Building the future" tail after the org goes. Only
 * decoration is removed; the org's own words are never changed.
 */
export function stripOrgNoise(raw: string): string {
  const s = raw.replace(PICTO, " ").replace(HIRING_NOTE, "").replace(/\s+/g, " ").trim();
  const [head, ...tail] = s.split(/\s+[-–—|]\s+/);
  return (tail.length && tail.every(isTagline) ? head : s).replace(/^[\s,;:·•|-]+|[\s,;:·•|-]+$/g, "");
}

// "Director of Brand Marketing, cocokind" -> cocokind. Not "Role, Toronto, ON", "Role, MBA" or
// "VP, Product": a place, a credential or a job area after the comma is never the org.
const CORP_SUFFIX = /^(?:inc|llc|ltd|corp|co|plc|gmbh)\.?$/i;
const JOB_AREA = /^(?:(?:product|sales|operations|growth|brands?|strategy|finance|engineering|research|business|development|people|hr|design|digital|media|e-?commerce|retail|events|pr|public|relations|global|north|america|americas|emea|apac|us|na|international|data|technology|tech|it|legal|talent|culture|community|customer|success|experience|innovation|education|insights|commercial|beauty|skincare|wellness|and|&|of|the)\s*)+$/i;

function commaOrg(s: string): { role: string; org: string } | undefined {
  const segs = s.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
  if (segs.length < 2) return undefined;
  const take = CORP_SUFFIX.test(segs.at(-1)!) && segs.length > 2 ? 2 : 1;
  const last = segs.slice(-take).join(", "), role = segs.slice(0, -take).join(", ");
  if (!looksLikeRole(role) || CREDENTIAL.test(last) || isLocation(s) || isLocation(last) || JOB_AREA.test(last)) return undefined;
  const org = cleanOrg(last);
  return org ? { role, org } : undefined;
}

// "Naturium Influencer Marketing Manager" -> Naturium, only when the leading words are a known org
// and what follows is a role. An unknown leading word is never guessed to be an org.
function leadingOrg(s: string, knownOrgs: string[]): { role: string; org: string } | undefined {
  const known = new Set(knownOrgs.map(normOrg).filter(Boolean));
  const words = s.trim().split(/\s+/);
  for (let n = Math.min(3, words.length - 1); n >= 1; n--) {
    const org = words.slice(0, n).join(" "), role = words.slice(n).join(" ");
    if (known.has(normOrg(org)) && looksLikeRole(role)) return { role, org };
  }
  return undefined;
}

/**
 * The first known org (spec example or named-target org) the text names as a whole phrase, in the
 * spec's spelling. A one-word org must match a capitalised word or its exact spelling, so "well
 * versed" never names "Versed". Earliest in the text wins.
 */
export function knownOrgIn(text: string, knownOrgs: string[]): string | undefined {
  const hay = ` ${normOrg(text)} `;
  let best: { org: string; at: number } | undefined;
  for (const org of knownOrgs) {
    const n = normOrg(org);
    const at = n ? hay.indexOf(` ${n} `) : -1;
    if (at < 0 || (best && best.at <= at)) continue;
    if (!n.includes(" ") && !capitalisedWord(text, org)) continue;
    best = { org, at };
  }
  return best?.org;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const capitalisedWord = (text: string, org: string) =>
  [...text.matchAll(new RegExp(`(?<![\\w-])${escapeRe(org.trim())}(?![\\w-])`, "gi"))].some(m => m[0] === org.trim() || /^[A-Z0-9]/.test(m[0]));

/**
 * The headline part of a LinkedIn search snippet ("# Name\n\nRole at Org\n\nCity…\n\n## About…"):
 * the text before the first "## " section, without "ex-" / "former" / "Prev." clauses, so a past
 * employer in the About or Experience text is never read as the current org.
 */
export function snippetHeadline(snippet: string): string {
  return snippet.split(/\n#{2,}\s/)[0].slice(0, 300)
    .split(/\n+|\s*[|·•]\s*/)
    .map(x => x.replace(/^#\s.*$/, "").replace(/(?:^|[\s,;(])(?:ex-|former(?:ly)?\b|prev(?:ious(?:ly)?)?\b\.?).*$/i, "").replace(/[,;:\s]+$/, "").trim())
    .filter(Boolean).join("\n");
}

function result(name: string, headline: string, org: string | undefined): Parsed {
  const h = headline.replace(PICTO, " ").split(SEGMENT)[0].replace(TRUNCATED, "").replace(/\s+/g, " ").trim();
  return { name, ...(h ? { headline: h } : {}), ...(org ? { org } : {}) };
}

/**
 * A LinkedIn result's title as the parser and the quote check need it. Exa titles a profile with
 * the bare name ("alison evans adnani") and puts the headline in the snippet ("# Alison Evans
 * Adnani\n\nEarly Talent Leader | …"). A bare name is under the 20-character quote minimum and
 * has no role or org, so 233 of 270 cached profile results never became candidates (D61). When
 * the snippet opens with a heading that is the same name, the title is read as "Name - Headline"
 * and the quote is the heading and headline lines, verbatim from the snippet. Any other title is
 * returned as it is.
 */
export function linkedInTitle(title: string, snippet: string): { title: string; quote: string } {
  const same = { title, quote: title };
  const bare = title.replace(/\s*[|·\-–—]\s*LinkedIn\b.*$/i, "").trim();
  if (!bare || /\s[-–—|·•]\s/.test(bare)) return same;
  const m = /^\s*#\s+([^\n]+)\n+[ \t]*([^\n#][^\n]*)/.exec(snippet);
  if (!m) return same;
  const heading = m[1].trim(), headline = m[2].trim();
  const key = normName(bare);
  if (!key || normName(heading) !== key || !headline || isLocation(headline) || /^[\d,.]+\+?\s+(connections|followers)\b/i.test(headline)) return same;
  // The headline is one title part: its own " - " ("Recruiting @ Clio - RnD") reads as a segment
  // break, never as the title's separator (which would make "RnD" the org).
  return { title: `${heading} - ${headline.replace(/\s+[-–—]\s+/g, " · ")}`, quote: `${heading}\n${headline}` };
}

// The text a LinkedIn mention's quote (its title) is verified against.
export const linkedInEvidenceText = (title: string, snippet: string) => title + "\n" + snippet;
