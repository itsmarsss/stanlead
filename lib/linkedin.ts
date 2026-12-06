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
type Parsed = { name: string; headline?: string; org?: string };

export function parseLinkedInTitle(title: string, url?: string): Parsed | null {
  if (url !== undefined && !/linkedin\.com\/in\//i.test(url)) return null;
  const t = title.replace(/\s*[|·\-–—]\s*LinkedIn\b.*$/i, "").trim();
  const parts = t.split(/\s+[-–—]\s+/);
  const name = cleanName(parts[0] ?? "");
  if (!/^\S+\s+\S+/.test(name) || name.length > 60) return null;      // need at least first + last name
  if (parts.length === 1) return url !== undefined ? { name } : null;
  // A tagline after the real org ("Role at Acme - Building the future") is dropped.
  if (parts.length > 2 && isTagline(parts.at(-1)!)) return parseLinkedInTitle(parts.slice(0, -1).join(" - "), url);
  if (parts.length === 2) {
    const m = parts[1].match(/^(.*?)\s+at\s+(.*)$/i);
    if (m) { const org = cleanOrg(m[2]); return result(name, !org && notAnOrg(m[2]) ? parts[1] : m[1], org); }   // a too-long or sentence org stays in the headline
    const [first, ...rest] = parts[1].split(/\s*[|·•]\s*/);
    // "Acme | Building the future": the first segment is the org when the rest is a tagline.
    const org = rest.length && rest.every(isTagline) && !looksLikeRole(first) ? cleanOrg(first)
      : looksLikeRole(parts[1]) ? undefined : cleanOrg(parts[1]);
    return org ? { name, org } : result(name, parts[1], undefined);
  }
  const org = cleanOrg(parts.at(-1)!);
  return result(name, (org ? parts.slice(1, -1) : parts.slice(1)).join(" - "), org);
}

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
const isTagline = (s: string) => { const t = s.trim(); return (/[.!?]$/.test(t) && !ABBREV_END.test(t)) || GERUND_LEAD.test(t); };
const isSentence = (s: string) => isTagline(s) || s.trim().split(/\s+/).length > 5;
const notAnOrg = (raw: string) => { const s = bareOrg(raw); return !!s && (s.length > MAX_ORG || isSentence(s)); };

const looksLikeRole = (s: string) => ROLE.test(s) || /[|·•]/.test(s) || TRUNCATED.test(s.trim());

function cleanOrg(raw: string): string | undefined {
  const s = bareOrg(raw);
  return s && s.length <= MAX_ORG && !isSentence(s) ? s : undefined;
}

function bareOrg(raw: string): string | undefined {
  const s = raw.split(/\s*[|·•]\s*/)[0]
    .replace(/[,;]?\s*\bprev(?:ious(?:ly)?)?\b\.?.*$/i, "")
    .trim().replace(/[,;:]+$/, "").trim();
  if (!s || TRUNCATED.test(s) || /^linkedin$/i.test(s) || ROLE.test(s)) return undefined;
  return s;
}

function result(name: string, headline: string, org: string | undefined): Parsed {
  const h = headline.split(/\s*[|·•]\s*/)[0].replace(TRUNCATED, "").trim();
  return { name, ...(h ? { headline: h } : {}), ...(org ? { org } : {}) };
}

// The text a LinkedIn mention's quote (its title) is verified against.
export const linkedInEvidenceText = (title: string, snippet: string) => title + "\n" + snippet;
