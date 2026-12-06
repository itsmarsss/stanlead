// Pure page readers for the Save button. Each takes a Document (the live page in the content
// script, a jsdom document in tests) and the page URL, and returns what the popup shows. They
// read only what is already on the page: title, URL, a few meta tags and the profile header.
// No network, no storage, no scrolling or clicking.

export type SiteKind =
  | "linkedin" | "instagram" | "tiktok" | "youtube" | "x"
  | "substack" | "medium" | "beehiiv" | "web";

export interface PageRead {
  site: SiteKind;
  url: string;
  name: string;
  headline?: string;
  org?: string;
  handles: string[];
  mutuals: string[];
  mutualCount?: number;
  bio?: string;
  title: string;
}

const MAX = { name: 80, headline: 200, org: 80, bio: 300 };

export function clean(s: string | null | undefined, max = 300): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

function meta(doc: Document, key: string): string {
  const el = doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`);
  return clean(el?.getAttribute("content"));
}

function text(doc: Document | Element, sel: string): string {
  return clean(doc.querySelector(sel)?.textContent);
}

/** "Jane Doe | Speaker | Some Conf" → "Jane Doe": the first segment of a page title. */
export function firstSegment(title: string): string {
  return clean(title.split(/\s+[|\-–—·•:]\s+/)[0]);
}

/** A short run of capitalised words, the shape of a person's name ("Lorinda Chaney", "Dr. Ana de la Cruz"). */
export function looksLikeName(s: string): boolean {
  if (!s || s.length > 50) return false;
  const words = s.split(" ");
  if (words.length < 2 || words.length > 5) return false;
  return /^[\p{Lu}]/u.test(words[0]) && /^[\p{Lu}]/u.test(words[words.length - 1]) && !/[0-9@#|]/.test(s);
}

export function siteOf(url: URL): SiteKind {
  const h = url.hostname.replace(/^www\.|^m\./, "");
  if (h.endsWith("linkedin.com")) return "linkedin";
  if (h === "instagram.com") return "instagram";
  if (h === "tiktok.com") return "tiktok";
  if (h === "youtube.com") return "youtube";
  if (h === "x.com" || h === "twitter.com") return "x";
  if (h.endsWith("substack.com")) return "substack";
  if (h === "medium.com" || h.endsWith(".medium.com")) return "medium";
  if (h.endsWith("beehiiv.com")) return "beehiiv";
  return "web";
}

/** The handle a profile URL names, as "@handle", or null for non-profile paths. */
export function handleFromUrl(url: URL, site: SiteKind): string | null {
  const seg = url.pathname.split("/").filter(Boolean);
  const at = seg.find(s => s.startsWith("@"));
  const reserved = new Set(["explore", "p", "reel", "reels", "stories", "home", "search", "i", "watch", "feed", "settings", "notifications", "messages", "hashtag", "intent", "share", "status"]);
  switch (site) {
    case "instagram": case "x":
      return seg[0] && !reserved.has(seg[0].toLowerCase()) ? "@" + seg[0] : null;
    case "tiktok": case "youtube": case "medium":
      return at ?? null;
    case "substack":
      if (at) return at;
      { const sub = url.hostname.split(".")[0]; return sub && sub !== "www" && sub !== "substack" ? "@" + sub : null; }
    case "linkedin":
      return seg[0] === "in" && seg[1] ? "linkedin.com/in/" + decodeURIComponent(seg[1]) : null;
    default:
      return null;
  }
}

/**
 * LinkedIn's visible mutuals line, in any of its shapes:
 * "Alice Chen is a mutual connection", "Alice Chen and Bob Li are mutual connections",
 * "Alice Chen, Bob Li, and 12 other mutual connections", "14 mutual connections".
 */
export function parseMutuals(line: string): { names: string[]; count?: number } {
  const s = clean(line);
  let m = s.match(/^(\d[\d,]*)\s+mutual connections?$/i);
  if (m) return { names: [], count: Number(m[1].replace(/,/g, "")) };
  m = s.match(/^(.+?),?\s+and\s+(\d[\d,]*)\s+other mutual connections?$/i);
  if (m) {
    const names = splitNames(m[1]);
    return { names, count: names.length + Number(m[2].replace(/,/g, "")) };
  }
  m = s.match(/^(.+?)\s+(?:is a mutual connection|are mutual connections)$/i);
  if (m) {
    const names = splitNames(m[1]);
    return { names, count: names.length };
  }
  return { names: [] };
}

function splitNames(s: string): string[] {
  return s.split(/\s*,\s*|\s+and\s+/).map(x => clean(x, MAX.name)).filter(Boolean);
}

function readLinkedIn(doc: Document, base: Partial<PageRead>): Partial<PageRead> {
  const main = doc.querySelector("main") ?? doc.body;
  const h1 = main?.querySelector("h1");
  const name = clean(h1?.textContent, MAX.name) || firstSegment(meta(doc, "og:title") || doc.title);
  // The headline is the first block of text after the name in the top card.
  let headline = text(main ?? doc, ".text-body-medium");
  if (!headline && h1) {
    let el: Element | null = h1.closest("div") ?? h1;
    for (let i = 0; i < 3 && el && !headline; i++) {
      el = el.nextElementSibling;
      headline = clean(el?.textContent, MAX.headline);
    }
  }
  // Current company: the top card's company button, else the first experience entry.
  let org = "";
  const btn = doc.querySelector('[aria-label^="Current company:"]');
  if (btn) org = clean(btn.getAttribute("aria-label")?.replace(/^Current company:\s*/, "").replace(/\.\s*Click.*$/, ""));
  if (!org) {
    const exp = doc.getElementById("experience")?.closest("section");
    const line = Array.from(exp?.querySelectorAll('span[aria-hidden="true"]') ?? [])
      .map(e => clean(e.textContent)).find(t => / · (Full-time|Part-time|Self-employed|Contract|Internship|Freelance)/i.test(t));
    if (line) org = line.split(" · ")[0];
  }
  if (!org && headline) {
    const at = headline.match(/\b(?:at|@)\s+([^|,·]+)/);
    if (at) org = clean(at[1]);
  }
  // The mutuals line: the shortest element whose own text matches the pattern.
  let mutuals: string[] = []; let mutualCount: number | undefined;
  const cands = Array.from((main ?? doc).querySelectorAll("a, span, p, div"))
    .map(e => clean(e.textContent))
    .filter(t => t.length < 300 && /mutual connection/i.test(t))
    .sort((a, b) => a.length - b.length);
  for (const t of cands) {
    const r = parseMutuals(t);
    if (r.count !== undefined) { mutuals = r.names; mutualCount = r.count; break; }
  }
  return { ...base, name, headline: clean(headline, MAX.headline), org: clean(org, MAX.org), mutuals, mutualCount };
}

/** "Jane Doe (@janedoe) • Instagram photos and videos" / "Jane (@jane) | TikTok" / "Jane (@jane) / X". */
function nameBeforeHandle(s: string): string {
  const m = s.match(/^(.+?)\s*\(@[\w.]+\)/);
  return m ? clean(m[1], MAX.name) : "";
}

function readSocial(doc: Document, site: SiteKind, base: Partial<PageRead>): Partial<PageRead> {
  const ogTitle = meta(doc, "og:title");
  const desc = meta(doc, "og:description") || meta(doc, "description");
  let name = "", bio = "";
  if (site === "instagram") {
    name = nameBeforeHandle(ogTitle) || nameBeforeHandle(doc.title) || text(doc, "header section span[dir=auto]");
    bio = text(doc, "header h1") || clean(desc.replace(/^[\d.,KkMm]+ Followers.*?-\s*/, "").replace(/^See Instagram photos and videos from .*$/, ""));
  } else if (site === "tiktok") {
    name = text(doc, '[data-e2e="user-subtitle"]') || nameBeforeHandle(ogTitle) || nameBeforeHandle(doc.title);
    bio = text(doc, '[data-e2e="user-bio"]') || desc;
  } else if (site === "x") {
    name = clean(doc.querySelector('[data-testid="UserName"] span')?.textContent, MAX.name) || nameBeforeHandle(doc.title) || nameBeforeHandle(ogTitle);
    bio = text(doc, '[data-testid="UserDescription"]') || desc;
  } else {
    // YouTube channel: og:title is the channel name; the description is the about text.
    name = clean(ogTitle, MAX.name) || firstSegment(doc.title.replace(/\s*-\s*YouTube$/, ""));
    bio = desc;
  }
  return { ...base, name: name || firstSegment(ogTitle || doc.title), bio: clean(bio, MAX.bio), headline: clean(bio, MAX.headline) };
}

function readGeneric(doc: Document, site: SiteKind, base: Partial<PageRead>): Partial<PageRead> {
  const ogTitle = meta(doc, "og:title");
  const siteName = meta(doc, "og:site_name");
  const desc = meta(doc, "og:description") || meta(doc, "description");
  const h1 = text(doc, "main h1") || text(doc, "h1");
  const author = meta(doc, "author");
  let name = "";
  if (site === "medium") name = firstSegment((ogTitle || doc.title).replace(/\s+[–-]\s+Medium$/, ""));
  if (!name && looksLikeName(h1)) name = h1;
  if (!name && looksLikeName(author)) name = author;
  if (!name) name = firstSegment(ogTitle) || firstSegment(doc.title) || h1;
  const org = siteName && siteName.toLowerCase() !== name.toLowerCase() && !/^(medium|substack|beehiiv)$/i.test(siteName) ? siteName : "";
  return { ...base, name: clean(name, MAX.name), headline: clean(desc, MAX.headline), org: clean(org, MAX.org), bio: clean(desc, MAX.bio) };
}

export function extractPage(doc: Document, href: string): PageRead {
  const url = new URL(href);
  const site = siteOf(url);
  const handle = handleFromUrl(url, site);
  const base: Partial<PageRead> = { site, url: url.origin + url.pathname, title: clean(doc.title), handles: handle ? [handle] : [], mutuals: [] };
  const read =
    site === "linkedin" ? readLinkedIn(doc, base)
    : site === "instagram" || site === "tiktok" || site === "youtube" || site === "x" ? readSocial(doc, site, base)
    : readGeneric(doc, site, base);
  const out: PageRead = {
    site, url: base.url!, title: base.title!, name: read.name ?? "", handles: read.handles ?? [], mutuals: read.mutuals ?? [],
  };
  if (read.headline) out.headline = read.headline;
  if (read.org) out.org = read.org;
  if (read.bio) out.bio = read.bio;
  if (read.mutualCount !== undefined) out.mutualCount = read.mutualCount;
  return out;
}
