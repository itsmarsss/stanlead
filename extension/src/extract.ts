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
  /** LinkedIn's mutual-connections list (a people search filtered to someone's connections). */
  kind?: "mutuals-list";
  /** On that list: whose connections these are, from the filter pill or heading. */
  mutualsOf?: string;
  /** On that list: every visible result card. */
  mutualCards?: MutualCard[];
  /** A LinkedIn profile's own photo (D62): a media.licdn.com url, loaded only in her browser. */
  photo?: string;
}

export interface MutualCard { name: string; headline?: string; location?: string; url?: string; photo?: string }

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
  const photo = main && base.url ? ownPhoto(main, name, base.url, base.url) : undefined;
  return { ...base, name, headline: clean(headline, MAX.headline), org: clean(org, MAX.org), mutuals, mutualCount, ...(photo ? { photo } : {}) };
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

/**
 * LinkedIn's mutual-connections list: the people search reached from "N mutual connections"
 * (`/search/results/people/?facetConnectionOf=…` or `?network=…&connectionOf=…`).
 */
export function isMutualsList(url: URL): boolean {
  if (siteOf(url) !== "linkedin" || !url.pathname.startsWith("/search/results/people")) return false;
  return url.searchParams.has("facetConnectionOf") || url.searchParams.has("connectionOf");
}

/** The person whose connections the list shows: "Connections of: Lorinda Chaney" on the filter pill, or a heading. */
export function mutualsOwner(doc: Document): string {
  const texts = Array.from(doc.querySelectorAll("button, h1, h2, h3, span, label, div"))
    .filter(e => !e.querySelector("button, h1, h2, h3, div"))
    .map(e => clean(e.textContent)).filter(t => t && t.length < 120);
  for (const t of texts) {
    const m = t.match(/^Connections of:?\s+(.+)$/i) ?? t.match(/^(.+?)['’]s\s+(?:mutual\s+)?connections$/i)
      ?? t.match(/^Mutual connections (?:with|of)\s+(.+)$/i);
    const name = m ? clean(m[1].replace(/\s*[✕×]\s*$/, ""), MAX.name) : "";
    if (looksLikeName(name)) return name;
  }
  return "";
}

/** A LinkedIn profile URL without tracking: https://www.linkedin.com/in/slug/. */
function profileUrl(href: string, base: string): string | undefined {
  try {
    const u = new URL(href, base);
    const seg = u.pathname.split("/").filter(Boolean);
    return siteOf(u) === "linkedin" && seg[0] === "in" && seg[1] ? `https://www.linkedin.com/in/${seg[1]}/` : undefined;
  } catch { return undefined; }
}

// ---- A people-search result card (the mutual-connections list, a keyword search) ----
//
// A card is ONE person: its title link (the anchor to /in/… that holds the name), its headline and
// location lines, and that link's url. A card also shows other people: an insight line ("Oskar
// Ahn-Clifford, Byron Wolcott & 60 other mutual connections · 15,045 followers"), its little
// avatars, "Visit my website". Those are never the card's person (live, Dec 6: a card for Dietrich
// van Loorn gave three "mutuals" with Lorinda, two of them from Dietrich's insight line).

/** The elements LinkedIn has used for one result (old list items, the newer role=listitem divs). */
const CARD_SEL = 'li, [role="listitem"], [data-chameleon-result-urn], [data-view-name="search-entity-result-universal-template"], [data-view-name="people-search-result"], .entity-result';
/** A line about other people or counts: the insight line, a follower count. */
const INSIGHT = /\bmutual connections?\b|\bfollowers?\b|\bconnections? in common\b/i;
/** Where an insight line's names end: "& 60 other mutual connections", "is a mutual connection", "15,045 followers". */
const INSIGHT_TAIL = /(?:,?\s*(?:and|&)\s*)?\d[\d,.]*\s*[KkMm]?\s+other\s+mutual connections?|\s*(?:is a|are)\s+mutual connections?|\d[\d,.]*\s*[KkMm]?\s+followers?|\bmutual connections?\b|\bconnections? in common\b|\bfollowers?\b/i;
const DEGREE_LINE = /^(?:[·•]\s*)?(?:1st|2nd|3rd\+?)(?:\s+degree connection)?$/i;
const NOT_A_LINE = /^(?:message|connect|follow|following|pending|visit my website|view my (?:portfolio|newsletter|website|blog)|book an appointment|current:|past:|summary:|skills:|status is |linkedin member$)/i;

const lines = (el: Element) => visibleText(el).split(/\n+/).map(l => clean(l)).filter(Boolean);

/** "Oskar Ahn-Clifford, Byron Wolcott" (and nothing else): the names an insight line lists. */
function nameList(head: string): boolean {
  const parts = head.split(/\s*,\s*|\s+(?:and|&)\s+|\s*&\s*/).map(x => x.trim()).filter(Boolean);
  return parts.every(x => x.length <= 60 && x.split(" ").length <= 5 && !/[\d·•|@:]/.test(x));
}

/** The name a profile anchor shows: its visible name span, else its first line of text, never an image's alt. */
export function anchorName(a: Element): string {
  const hidden = clean(a.querySelector('[aria-hidden="true"]')?.textContent, MAX.name);
  if (hidden && !DEGREE_LINE.test(hidden)) return hidden.split(/\s+[·•]\s+/)[0];
  const first = lines(a).map(l => l.replace(/View .+?[’']s\s+profile/i, "").trim()).find(Boolean) ?? "";
  return clean(first.split(/\s+[·•]\s+/)[0], MAX.name);
}

/**
 * Whether a profile anchor is one of the people an insight line names (or a follower count's):
 * walking up from it, the first element with an insight line has that line carrying the anchor's
 * name, as one of a plain list of names before "… mutual connections" / "… followers".
 */
export function inInsight(a: Element, stop: Element): boolean {
  const name = anchorName(a);
  if (INSIGHT.test(name)) return true;
  for (let el = a.parentElement; el; el = el.parentElement) {
    const hits = lines(el).filter(l => INSIGHT.test(l));
    if (hits.length) {
      return !!name && hits.some(l => {
        const at = l.search(INSIGHT_TAIL);
        return l.includes(name) && l.indexOf(name) < at && nameList(l.slice(0, at));
      });
    }
    if (el === stop) break;
  }
  return false;
}

/** The headline and location lines of a card: by LinkedIn's classes, else the text lines after the name. */
function cardLines(card: Element, name: string): { headline?: string; location?: string } {
  const byClass = (sel: string) => clean(card.querySelector(sel)?.textContent, MAX.headline);
  let headline = byClass(".entity-result__primary-subtitle, [class*='primary-subtitle']");
  let location = byClass(".entity-result__secondary-subtitle, [class*='secondary-subtitle']");
  if (!headline) {
    const ls = lines(card);
    const from = ls.findIndex(l => l.startsWith(name));
    const rest: string[] = [];
    for (const l of ls.slice(from + 1)) {
      if (INSIGHT.test(l)) break;                     // the insight line and what follows are about others
      const t = l.replace(/^[·•]\s*/, "");
      if (!t || DEGREE_LINE.test(t) || NOT_A_LINE.test(t) || /^View .+[’']s\s+profile$/i.test(t)) continue;
      rest.push(t);
    }
    headline = clean(rest[0], MAX.headline);
    if (!location) location = clean(rest[1], MAX.headline);
  }
  return { ...(headline ? { headline } : {}), ...(location ? { location } : {}) };
}

// ---- A person's own photo (D62) ----
//
// Only LinkedIn's member photos (https://media.licdn.com/dms/image/…): never a data: url, never the
// grey "ghost" avatar LinkedIn shows for people without a photo, and never another person's face
// (the insight line's little avatars, a neighbouring card's photo).

export const PHOTO_MAX = 1_000;
const GHOST = /ghost|placeholder|default[-_]?avatar/i;

/** A LinkedIn member photo url, or undefined: https, media.licdn.com, /dms/image/, ≤ PHOTO_MAX. */
export function liPhotoUrl(raw: string | null | undefined): string | undefined {
  const s = (raw ?? "").trim();
  if (!s || s.length > PHOTO_MAX) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.host !== "media.licdn.com" || u.username || u.password || !u.pathname.startsWith("/dms/image/")) return undefined;
    return GHOST.test(u.pathname) ? undefined : u.href;
  } catch { return undefined; }
}

/** The /in/{slug} a profile link names, whatever its host (the real-Chrome test build serves LinkedIn locally). */
const inSlug = (u: string, base: string) => {
  try { const seg = new URL(u, base).pathname.split("/").filter(Boolean); return seg[0] === "in" && seg[1] ? seg[1].toLowerCase() : undefined; } catch { return undefined; }
};
const personKey = (s: string) => s.split(",")[0].toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/**
 * The photo of `name` inside `root` (one card, or a profile's main): an <img> whose alt names them,
 * or with no alt, one inside a link to their own profile (`url`). An image inside a link to anyone
 * else, an alt naming anyone else, or LinkedIn's ghost avatar is never theirs.
 */
export function ownPhoto(root: Element, name: string, url: string | undefined, href: string): string | undefined {
  const want = personKey(name), mine = url ? inSlug(url, href) : undefined;
  if (!want) return undefined;
  for (const img of Array.from(root.querySelectorAll("img"))) {
    if (GHOST.test(img.getAttribute("class") ?? "")) continue;
    const a = img.closest('a[href*="/in/"]');
    const linked = a && root.contains(a) ? inSlug(a.getAttribute("href") ?? "", href) : undefined;
    if (linked && linked !== mine) continue;                                 // someone else's link
    const alt = personKey(img.getAttribute("alt") ?? "");
    if (alt ? !` ${alt} `.includes(` ${want} `) : !(linked && linked === mine)) continue;
    const src = liPhotoUrl(img.getAttribute("src")) ?? liPhotoUrl(img.getAttribute("data-delayed-url"));
    if (src) return src;
  }
  return undefined;
}

/**
 * Every visible result card on the list: ONE person per card (its title link's name, headline,
 * location and profile url). Hidden "LinkedIn Member" cards are skipped. Names on a card's insight
 * line, its follower line or its avatars are never read as people.
 */
export function readMutualCards(doc: Document, href: string): MutualCard[] {
  const root = doc.querySelector("main") ?? doc.body;
  if (!root) return [];
  const out: MutualCard[] = [];
  const seen = new Set<string>();
  const done = new Set<Element>();
  for (const a of Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]'))) {
    const url = profileUrl(a.getAttribute("href") ?? "", href);
    if (!url) continue;
    const card = a.closest(CARD_SEL);
    const inRoot = card && root.contains(card) ? card : null;
    if (inRoot && done.has(inRoot)) continue;        // this card's person is already read: the rest is about others
    const name = anchorName(a);
    if (!name) continue;                              // a photo or avatar link: never a name
    if (inInsight(a, inRoot ?? root)) continue;
    if (inRoot) done.add(inRoot);
    if (/^linkedin member$/i.test(name) || seen.has(url)) continue;
    seen.add(url);
    const photo = ownPhoto(inRoot ?? a.parentElement ?? a, name, url, href);
    out.push({ name, url, ...cardLines(inRoot ?? a.parentElement ?? a, name), ...(photo ? { photo } : {}) });
  }
  return out;
}

export function extractPage(doc: Document, href: string): PageRead {
  const url = new URL(href);
  const site = siteOf(url);
  if (isMutualsList(url)) {
    const cards = readMutualCards(doc, href);
    const owner = mutualsOwner(doc);
    return {
      site, kind: "mutuals-list", url: url.origin + url.pathname + url.search, title: clean(doc.title), name: owner, handles: [],
      mutuals: cards.map(c => c.name), mutualCards: cards, ...(owner ? { mutualsOf: owner } : {}),
    };
  }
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
  if (read.photo) out.photo = read.photo;
  return out;
}

// ---- Browser Scout: what a page shows (D52) ----

export interface VisibleRead {
  url: string;
  title: string;
  ogTitle?: string;
  ogDescription?: string;
  text: string;
  links: string[];
  /** On a LinkedIn profile: its own photo (D62). */
  photo?: string;
}

export const VISIBLE_TEXT_MAX = 12_000;
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "IFRAME", "CANVAS"]);
const BLOCK = /^(P|DIV|LI|H[1-6]|SECTION|ARTICLE|HEADER|FOOTER|BR|TR|BLOCKQUOTE|PRE|DD|DT|FIGCAPTION|TD|TH|MAIN|ASIDE|NAV)$/;

/** The text a reader sees: innerText where the browser has it, else the text nodes outside scripts and hidden elements. */
export function visibleText(root: Element): string {
  const inner = (root as HTMLElement).innerText;
  if (typeof inner === "string" && inner.trim()) return inner;
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) { out.push(n.textContent ?? ""); return; }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    if (SKIP.has(el.tagName.toUpperCase()) || el.hasAttribute("hidden") || el.classList.contains("visually-hidden") || el.classList.contains("sr-only")) return;
    const block = BLOCK.test(el.tagName.toUpperCase());
    if (block) out.push("\n");
    el.childNodes.forEach(walk);
    if (block) out.push("\n");
  };
  walk(root);
  return out.join("");
}

/**
 * One page for browser Scout: title, og tags, the main text (main/article/role=main, else body;
 * whitespace collapsed per line, capped at VISIBLE_TEXT_MAX) and up to 100 absolute http(s) links.
 * Reads only what the page already shows; no clicking or scrolling.
 */
export function readVisible(doc: Document, href: string): VisibleRead {
  const root = doc.querySelector("main, article, [role=main]") ?? doc.body ?? doc.documentElement;
  const lines = visibleText(root).split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const dedup = lines.filter((l, i) => l !== lines[i - 1]);
  const ogTitle = meta(doc, "og:title"), ogDescription = meta(doc, "og:description") || meta(doc, "description");
  let text = dedup.join("\n");
  if (ogDescription && !text.includes(ogDescription)) text = `${ogDescription}\n${text}`;
  if (text.length > VISIBLE_TEXT_MAX) text = text.slice(0, VISIBLE_TEXT_MAX);
  const links: string[] = [];
  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    try {
      const u = new URL(a.getAttribute("href") ?? "", href);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = "";
      if (!links.includes(u.href)) links.push(u.href);
    } catch { /* not a URL */ }
    if (links.length >= 100) break;
  }
  // A LinkedIn profile's own photo (D62): the top card's, for the person its h1 names.
  let photo: string | undefined;
  try {
    const u = new URL(href);
    const h1 = clean(root.querySelector("h1")?.textContent, MAX.name);
    if (siteOf(u) === "linkedin" && /^\/in\/[^/]+\/?$/.test(u.pathname) && h1) photo = ownPhoto(root, h1, href, href);
  } catch { /* not a URL */ }
  return { url: href, title: clean(doc.title, 500), ...(ogTitle ? { ogTitle } : {}), ...(ogDescription ? { ogDescription } : {}), text, links, ...(photo ? { photo } : {}) };
}
