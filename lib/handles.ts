// A's handles, booking link, Stan Store offers and writing samples from URLs and page text
// (dev/docs/05-pipeline.md § Step 1). Pure: code, not the LLM, decides which handles are A's, so
// A can be recognised later, and which lines on A's pages are A's writing.
import { normName } from "./people";
import type { Offer, OfferKind, Page, StyleSource } from "./types";

export const LINK_IN_BIO_DOMAINS = ["stan.store", "linktr.ee", "beacons.ai", "bio.link", "lnk.bio", "solo.to", "hoo.be"];

const RESERVED = new Set(["p", "reel", "reels", "explore", "watch", "channel", "c", "user", "home", "share", "intent", "hashtag"]);
const HANDLE = /^[a-z0-9._-]{1,40}$/i;

type Pattern = { domain: string; at: boolean };   // at = the handle is written with a leading "@" in the path

// instagram.com/<h>, tiktok.com/@<h>, youtube.com/@<h>, x.com/<h>, twitter.com/<h>, threads.net/@<h>,
// twitch.tv/<h>, github.com/<h>, stan.store/<h>, linktr.ee/<h>; <h>.substack.com is handled separately.
const PATTERNS: Pattern[] = [
  { domain: "instagram.com", at: false },
  { domain: "tiktok.com", at: true },
  { domain: "youtube.com", at: true },
  { domain: "x.com", at: false },
  { domain: "twitter.com", at: false },
  { domain: "threads.net", at: true },
  { domain: "twitch.tv", at: false },
  { domain: "github.com", at: false },
  { domain: "stan.store", at: false },
  { domain: "linktr.ee", at: false },
];

function parse(url: string): URL | null {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch { return null; }
}

// "www.", "m." and "mobile." are the same site.
const bareHost = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");

export function isLinkInBio(url: string): boolean {
  const u = parse(url);
  return !!u && LINK_IN_BIO_DOMAINS.includes(bareHost(u));
}

/** "@h" for a profile URL on a known platform, else null. Query strings and trailing slashes are ignored. */
export function handleFromUrl(url: string): string | null {
  const u = parse(url);
  if (!u) return null;
  const host = bareHost(u);
  const sub = host.match(/^([a-z0-9-]+)\.substack\.com$/);
  if (sub) return sub[1] === "www" ? null : "@" + sub[1].toLowerCase();
  const p = PATTERNS.find(x => x.domain === host);
  if (!p) return null;
  const first = u.pathname.split("/").filter(Boolean)[0];
  if (!first) return null;
  let h = decodeURIComponent(first);
  if (p.at) {
    if (!h.startsWith("@")) return null;
    h = h.slice(1);
  }
  if (RESERVED.has(h.toLowerCase()) || !HANDLE.test(h)) return null;
  return "@" + h.toLowerCase();
}

export function handlesFromUrls(urls: string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    const h = handleFromUrl(url);
    if (h && !out.includes(h)) out.push(h);
  }
  return out;
}

/**
 * The "Book a call" link: A's first stan.store/<h>, else the first calendly.com or cal.com link,
 * else undefined. Pass only A's own URLs (their links and their link-in-bio pages' links), never
 * links found on other people's pages.
 */
export function pickBookingUrl(ownUrls: string[]): string | undefined {
  for (const url of ownUrls) {
    const u = parse(url);
    if (u && bareHost(u) === "stan.store" && handleFromUrl(url)) return `https://stan.store/${handleFromUrl(url)!.slice(1)}`;
  }
  for (const url of ownUrls) {
    const u = parse(url);
    if (u && (bareHost(u) === "calendly.com" || bareHost(u) === "cal.com") && u.pathname.split("/").filter(Boolean).length) {
      return `https://${bareHost(u)}${u.pathname.replace(/\/+$/, "")}`;
    }
  }
  return undefined;
}

// ---- A's Stan Store (D43) ----
// fetchPage keeps a page's text and links, not its HTML. On a Stan Store page the text runs the
// product cards together ("Title" "Description" "$17" "$27" with no breaks), but each card links
// to stan.store/<h>/p/<slug>, and the slug is the title as first written (lower case, letters and
// digits, "-" for spaces, sometimes a random suffix). So code finds each title in the text by its
// slug, takes the exact text span as the title, and the first price after it.

const isStan = (u: URL) => bareHost(u) === "stan.store";

/** A's storefront page, https://stan.store/<h>, from A's own URLs (the same rule as the booking link), else undefined. */
export function storefrontUrl(ownUrls: string[]): string | undefined {
  for (const url of ownUrls) {
    const u = parse(url);
    const h = u && isStan(u) ? handleFromUrl(url) : null;
    if (h) return `https://stan.store/${h.slice(1)}`;
  }
  return undefined;
}

/** True for a store's own page (stan.store/<h>), not a product page or the Stan home page. */
export function isStorefront(url: string): boolean {
  const u = parse(url);
  return !!u && isStan(u) && u.pathname.split("/").filter(Boolean).length === 1 && !!handleFromUrl(url);
}

const KINDS: [OfferKind, RegExp][] = [
  ["community", /\b(community|circle|club|discord|skool|mastermind)\b/i],
  ["membership", /\b(membership|subscription|vip)\b/i],
  ["course", /\b(course|program|programme|academy|curriculum|masterclass)\b/i],
  ["coaching", /\b(coaching|coach|1:1|1-on-1|one[- ]on[- ]one|session|call|consult\w*|mentorship|mentoring|audit)\b/i],
  ["event", /\b(webinar|workshop|live|summit|retreat|bootcamp|challenge|event|class)\b/i],
];

export const OFFER_KINDS: OfferKind[] = ["digital product", "coaching", "course", "community", "membership", "event", "freebie"];

/** The kind of an offer from its title (then its description); "digital product" when nothing says otherwise. */
export function offerKind(title: string, description = "", price?: string): OfferKind {
  if (/\bfree\b/i.test(title) || /^\D*0(\.00)?$/.test(price ?? "")) return "freebie";
  for (const text of [title, description]) {
    const hit = KINDS.find(([, re]) => re.test(text));
    if (hit) return hit[0];
  }
  return "digital product";
}

const PRICE = /[$€£]\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g;   // "$1,000" or "$9.99"; Stan writes thousands with commas
const MAX_OFFERS = 8;

type Card = { title: string; start: number; end: number; url?: string };
type Line = { text: string; start: number; end: number };

/**
 * The creator's display name (from the page title, "Name (@h) | Stan") and the offers on a Stan
 * Store page as fetchPage read it. Offers are in page order, at most 8; template cards a creator
 * never filled in ("Get My [Template/eBook/Course] Now!") are skipped.
 */
export function parseStorefront(page: Pick<Page, "title" | "text" | "links">, store: string): { name?: string; offers: Offer[] } {
  const name = page.title.match(/^(.+?)\s*\(@[^)]*\)\s*\|\s*Stan\s*$/)?.[1].replace(/\s+/g, " ").trim();
  const handle = handleFromUrl(store);
  if (!handle) return { ...(name ? { name } : {}), offers: [] };

  const lines = linesOf(page.text);
  const cards = [...slugCards(page.text, lines, productUrls(page.links, handle))];
  cards.push(...priceCards(lines, cards));
  const sorted = cards
    .filter((c, i) => !/\[.*\]/.test(c.title) && cards.findIndex(x => x.title.toLowerCase() === c.title.toLowerCase()) === i)
    .sort((a, b) => a.start - b.start);
  const offers = sorted.map((c, i) => {
    const next = sorted.slice(i + 1).find(n => n.start >= c.end)?.start ?? Infinity;
    const after = page.text.slice(c.end, Math.min(next, c.end + CARD_CHARS));
    const { price, description } = cardPrice(after);
    return { title: c.title, kind: offerKind(c.title, description, price), ...(price ? { price } : {}), ...(c.url ? { url: c.url } : {}) };
  });
  return { ...(name ? { name } : {}), offers: pickOffers(offers) };
}

const CARD_CHARS = 300;   // a card's description and prices; Stan descriptions are a line or two

function linesOf(text: string): Line[] {
  const out: Line[] = [];
  for (const m of text.matchAll(/[^\n]+/g)) {
    const lead = m[0].length - m[0].trimStart().length;
    const t = m[0].trim();
    if (t) out.push({ text: t, start: m.index + lead, end: m.index + lead + t.length });
  }
  return out;
}

// Cards found by their product link's slug. When the page text keeps cards on their own lines
// (fetchPage breaks lines at block elements), the title is the whole line the slug matched.
function slugCards(text: string, lines: Line[], urls: string[]): Card[] {
  const { keyed, at } = keyText(text);
  const cards: Card[] = [];
  let cursor = 0;
  for (const url of urls) {
    const slug = url.split("/").pop()!;
    const hit = findSlug(keyed, slug, cursor) ?? findSlug(keyed, slug, 0);
    if (!hit) continue;
    let start = at[hit[0]], end = at[hit[1]] + 1;
    const line = lines.find(l => l.start <= start && end <= l.end);
    if (line && line.text.length <= end - start + 30) [start, end] = [line.start, line.end];
    else while (end < text.length && /[)\]!?]/.test(text[end])) end++;   // the slug drops a closing bracket or "!"
    cards.push({ title: text.slice(start, end).replace(/\s+/g, " ").trim(), start, end, url });
    cursor = hit[1] + 1;
  }
  return cards;
}

const isPriceLine = (l?: Line) => !!l && l.text.replace(PRICE, "").trim() === "";

// Cards whose product link has a renamed slug, found by layout: a line of prices with the title
// one line up, or two lines up when the line between is longer (a description under its title; a
// short line above is a section heading). Only for line-broken text.
function priceCards(lines: Line[], known: Card[]): Card[] {
  const onCard = (l: Line) => known.some(c => c.start < l.end && l.start < c.end);
  const free = (l: Line | undefined, after: number) => !!l && lines.indexOf(l) > after && !isPriceLine(l) && l.text.length <= 100;
  const out: Card[] = [];
  let prev = -1;
  lines.forEach((l, i) => {
    if (!isPriceLine(l)) return;
    const [one, two] = [lines[i - 1], lines[i - 2]];
    const above = [one, two].filter(x => free(x, prev));
    prev = i;
    if (above.some(onCard) || !free(one, i - 2)) return;     // a slug card's price, or nothing above
    const title = free(two, -1) && above.includes(two) && one.text.length > two.text.length ? two : one;
    out.push({ title: title.text, start: title.start, end: title.end });
  });
  return out;
}

// A card ends with its prices run together ("$17$27": sale, then regular), followed by a line
// break or the next card's text with no space. The price is the first of the first such run; a
// "$20,000 PER MONTH" inside the description is not the price.
function cardPrice(after: string): { price?: string; description: string } {
  const runs: RegExpExecArray[][] = [];
  for (const m of after.matchAll(PRICE)) {
    const last = runs.at(-1)?.at(-1);
    if (last && last.index + last[0].length === m.index) runs.at(-1)!.push(m);
    else runs.push([m]);
  }
  const run = runs.find(r => { const end = r.at(-1)!.index + r.at(-1)![0].length; return end === after.length || /[^ \t]/.test(after[end]); });
  return run ? { price: run[0][0], description: after.slice(0, run[0].index) } : { description: after };
}

// At most 8, in page order, but the first offer of each kind always makes it: a store of twenty
// guides and three coaching tiers still shows the coaching.
function pickOffers(offers: Offer[]): Offer[] {
  const keep = new Set<Offer>();
  for (const o of offers) if (![...keep].some(k => k.kind === o.kind)) keep.add(o);
  for (const o of offers) if (keep.size < MAX_OFFERS) keep.add(o);
  return offers.filter(o => keep.has(o)).slice(0, MAX_OFFERS);
}

// stan.store/<h>/p/<slug> links on the page, in page order, without query strings.
function productUrls(links: string[], handle: string): string[] {
  const out: string[] = [];
  for (const link of links) {
    const u = parse(link);
    if (!u || !isStan(u)) continue;
    const [h, p, slug, ...rest] = u.pathname.split("/").filter(Boolean);
    if (p !== "p" || !slug || rest.length || "@" + h.toLowerCase() !== handle) continue;
    const url = `https://stan.store/${h}/p/${slug}`;
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

// The text's letters and digits in lower case, with each one's index in the original text.
function keyText(text: string): { keyed: string; at: number[] } {
  let keyed = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i].toLowerCase();
    if (/[a-z0-9]/.test(c)) { keyed += c; at.push(i); }
  }
  return { keyed, at };
}

const slugKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MIN_KEY = 6;

// [first, last] keyed index of the slug's title, trying the slug without a random suffix ("-fx59873h") second.
function findSlug(keyed: string, slug: string, from: number): [number, number] | null {
  for (const k of [slugKey(slug), slugKey(slug.replace(/-[a-z0-9]{4,8}$/i, ""))]) {
    if (k.length < MIN_KEY) continue;
    const i = keyed.indexOf(k, from);
    if (i >= 0) return [i, i + k.length - 1];
  }
  return null;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Nothing invented: an offer is kept only when its title is in the text of one of A's pages
 * (case and spacing aside), and its price only when that page shows it too. Duplicates by title
 * are dropped; at most 8.
 */
export function offersOnPages(offers: Offer[], texts: string[]): Offer[] {
  const pages = texts.map(squash);
  const out: Offer[] = [];
  for (const o of offers) {
    const title = o.title.replace(/\s+/g, " ").trim();
    const page = title.length >= 3 ? pages.find(t => t.includes(title.toLowerCase())) : undefined;
    if (!page || out.some(x => x.title.toLowerCase() === title.toLowerCase())) continue;
    const price = o.price?.trim();
    out.push({ title, kind: o.kind, ...(price && page.includes(price.toLowerCase()) ? { price } : {}), ...(o.url ? { url: o.url } : {}) });
  }
  return out.slice(0, MAX_OFFERS);
}

/** The store's product page for a title, when one of the links has that title's slug. */
export function productUrlFor(title: string, links: string[], store: string): string | undefined {
  const handle = handleFromUrl(store);
  const k = slugKey(title);
  return handle && k.length >= MIN_KEY ? productUrls(links, handle).find(u => slugKey(u.split("/").pop()!).startsWith(k)) : undefined;
}

// ---- Whose store is it (live round 4) ----
// A stand-in store link that belonged to someone else gave Kay Brooks that creator's offers,
// handle, samples and platforms, while the model's own aboutA said the page wasn't hers. Code
// decides before any of the store is used: the store's name (its title, "Name (@h) | Stan") is
// A's name, or A's own words or other links name the store's handle.

export type StoreOwner = { own: boolean; why: "name" | "handle" | "unknown" | "mismatch" };

const nameWords = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

const containsRun = (hay: string[], needle: string[]) =>
  needle.length > 0 && hay.some((_, i) => needle.every((w, j) => hay[i + j] === w));

/**
 * Is this Stan Store A's? Yes when its name is A's (the same normalised name of two or more
 * words, or A's whole name inside it), when A's about line names the handle, when one of A's
 * other links (not a link-in-bio page) has it, or when the handle is A's name spelled out
 * (firstlast, lastfirst). With no name for A ("You" from a texted link) or none on the store,
 * there is nothing to contradict and the store is used. Otherwise it is someone else's.
 */
export function storeOwner(o: { storeName?: string; store: string; name: string; about?: string; otherUrls: string[] }): StoreOwner {
  const a = normName(o.name);
  if (!a || a === "you") return { own: true, why: "unknown" };
  const aw = a.split(" ");
  const h = handleFromUrl(o.store)?.slice(1);
  if (h) {
    const inAbout = new RegExp(`(^|[^a-z0-9_.])@?${h.replace(/[.]/g, "\\.")}($|[^a-z0-9_])`, "i").test(o.about ?? "");
    const others = handlesFromUrls(o.otherUrls.filter(u => !isLinkInBio(u)));
    const spelled = aw.length >= 2 && [aw.join(""), [...aw].reverse().join("")].includes(h.replace(/[._-]/g, ""));
    if (inAbout || others.includes(`@${h}`) || spelled) return { own: true, why: "handle" };
  }
  if (!o.storeName?.trim()) return { own: true, why: "unknown" };
  const same = aw.length >= 2 && normName(o.storeName) === a;
  if (same || containsRun(nameWords(o.storeName), nameWords(o.name))) return { own: true, why: "name" };
  return { own: false, why: "mismatch" };
}

/** True for any stan.store URL of this handle (the store, its products), to drop a store that isn't A's. */
export function isStoreOf(url: string, handle: string): boolean {
  const u = parse(url);
  return !!u && isStan(u) && handleFromUrl(url) === handle;
}

// ---- A's name from A's own pages (D48) ----
// The front door is a goal plus one link: the name is read from the link's page title in code.

/** A's name until one is given or read: one word, so the A-side search never looks it up. */
export const A_PLACEHOLDER = "You";

/** True for no name and for the "You" placeholder (Text StanLead, the CLI, a nameless run). */
export const isPlaceholderName = (name?: string) => {
  const n = normName(name ?? "");
  return !n || n === "you";
};

// Title pieces that are the platform or the page, never the person.
const BRAND_SEGMENT = /^(?:stan|stan store|linktree|linktr\.ee|beacons|beacons\.ai|bio\.link|lnk\.bio|solo\.to|hoo\.be|youtube|instagram|tiktok|twitter|x|threads|twitch|github|substack|medium|home|homepage|welcome|about|about me|blog|portfolio|official site|official website|website|contact|links?)$/i;
// Words that make a title a brand, a show or a page rather than a person's name.
const NOT_PERSON = /^(?:co|inc|llc|ltd|studios?|agency|media|shop|store|official|podcast|show|channel|blog|academy|club|coaching|designs?|labs?|group|company|collective|beauty|skin|skincare|fitness|news|tv|radio|magazine|the|and|of|for|photos?|videos?|watch|newest|links?|music|records|productions?|creative|consulting|marketing|digital|online|world|life|daily|kitchen|team|community|newsletter|home|welcome|my|your|our|songs?|albums?|tour|tickets|merch|books?|spotify|instagram|twitter|tiktok|youtube|facebook|website|apparel|official)$/i;
const NAME_WORD = /^\p{Lu}[\p{L}'’.-]*$/u;

/** Two to four capitalised words, no brand or page words: "Erin Treloar", "Mary-Kate O'Neil". */
export function looksLikePersonName(s: string, minWords = 2): boolean {
  const w = s.trim().split(/\s+/).filter(Boolean);
  if (w.length < minWords || w.length > 4 || s.length > 50) return false;
  if (!/\p{Ll}/u.test(s)) return false;
  return w.every(x => NAME_WORD.test(x) && !NOT_PERSON.test(x.replace(/[.'’]+$/, "")));
}

const PROFILE_HOSTS = new Set([...LINK_IN_BIO_DOMAINS, ...PATTERNS.map(p => p.domain), "youtube.com"]);

/**
 * A's name from the title of one of A's pages, or undefined. A Stan Store ("Name (@h) | Stan"),
 * a link-in-bio page ("Name | Linktree"), a profile on a known platform ("Name (@h) • Instagram
 * photos and videos", "Name - YouTube") give their display name; a personal site counts only when
 * a word of the name is in its host (erintreloar.com), so a business site's title isn't a name.
 */
export function nameFromTitle(title: string, url: string): string | undefined {
  const u = parse(url);
  if (!u || !title.trim()) return undefined;
  const host = bareHost(u);
  const profile = isLinkInBio(url) || (PROFILE_HOSTS.has(host) && !!handleFromUrl(url));
  if (PROFILE_HOSTS.has(host) && !profile) return undefined;
  const clean = title
    .replace(/\(@[^)]*\)/g, " ")
    .replace(/\bInstagram photos and videos\b/i, "Instagram")
    .replace(/\bWatch [^|]*TikTok Videos\b/i, " ");
  const segments = clean.split(/\s+[|•·–—:-]\s+|\s*[|•·]\s*/)
    .map(x => x.replace(/\s+Official$/i, "").replace(/\s+/g, " ").trim())
    .filter(x => x && !x.startsWith("@") && !BRAND_SEGMENT.test(x));
  if (profile) {
    // Stan's title is the display name; elsewhere the name must share a word with the handle,
    // so a brand's Linktree ("Morning Brew | Linktree") isn't taken for A's name.
    const h = (handleFromUrl(url) ?? u.pathname.split("/").filter(Boolean)[0] ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return segments.map(leadingName).find((x): x is string => !!x
      && (host === "stan.store" || nameWords(x).some(w => w.length >= 3 && h.includes(w))));
  }
  const site = host.replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]/g, "");
  for (const x of segments) {
    const run = inHost(x, site);
    if (run && looksLikePersonName(run)) return run;
  }
  return undefined;
}

// The name words a title piece starts with, before a comma or the first word that isn't a name:
// "Selena Gomez Songs, Instagram & Twitter Links" is "Selena Gomez".
function leadingName(piece: string): string | undefined {
  const words = piece.split(",")[0].trim().split(/\s+/);
  const n = words.findIndex(w => !NAME_WORD.test(w) || NOT_PERSON.test(w.replace(/[.'’]+$/, "")));
  const run = words.slice(0, n < 0 ? words.length : n).join(" ");
  return looksLikePersonName(run) ? run : undefined;
}

// The longest run of a title's words that are all in the host: "Paul Graham Essays" on
// paulgraham.com is "Paul Graham", "Welcome to Kay Brooks" on kaybrooks.com is "Kay Brooks".
function inHost(title: string, site: string): string | undefined {
  const words = title.split(/\s+/);
  const ok = words.map(w => {
    const n = nameWords(w).join("");
    return n.length >= 2 && site.includes(n);
  });
  let best: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let j = i;
    while (j < words.length && ok[j]) j++;
    if (j - i > best.length) best = words.slice(i, j);
  }
  return best.length >= 2 ? best.join(" ") : undefined;
}

// Stan first (its title is the display name), then link-in-bio pages, platform profiles, own sites.
const titleRank = (url: string) => {
  const u = parse(url);
  const host = u ? bareHost(u) : "";
  return host === "stan.store" ? 0 : isLinkInBio(url) ? 1 : PROFILE_HOSTS.has(host) ? 2 : 3;
};

/** A's name from the first of A's pages whose title gives one (nameFromTitle), best kind first. */
export function nameFromPages(pages: { url: string; title: string }[]): string | undefined {
  for (const p of [...pages].sort((a, b) => titleRank(a.url) - titleRank(b.url))) {
    const n = nameFromTitle(p.title, p.url);
    if (n) return n;
  }
  return undefined;
}

const squashName = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** The model's name for A, kept only when it is written on one of A's pages (text or title). */
export function verifiedName(name: string | null | undefined, pages: { title: string; text: string }[]): string | undefined {
  const n = (name ?? "").replace(/\s+/g, " ").trim();
  if (!n || isPlaceholderName(n) || n.length > 50 || /[@\d/]|https?:/i.test(n) || n.split(" ").length > 4) return undefined;
  const key = squashName(n);
  return pages.some(p => squashName(`${p.title}\n${p.text}`).includes(key)) ? n : undefined;
}

// ---- A's audience when the model gives none (live round 4) ----
// D44 promised normalized.audience, but the model left it out with two offers on the page. The
// fallback says only what the offer titles say: the kinds A sells and the topic words in titles.

const AUDIENCE_KIND: Record<OfferKind, string> = {
  "digital product": "digital products", coaching: "coaching", course: "courses", community: "community access",
  membership: "memberships", event: "events", freebie: "free resources",
};
const TITLE_STOP = new Set([
  "a", "an", "the", "my", "your", "our", "to", "for", "with", "and", "of", "in", "on", "by", "from", "how", "you", "me", "it", "is",
  "get", "now", "new", "free", "freebie", "access", "bundle", "guide", "ebook", "template", "templates", "course", "courses", "call",
  "calls", "coaching", "coach", "session", "sessions", "program", "programme", "masterclass", "workshop", "webinar", "live", "class",
  "community", "membership", "vip", "club", "mins", "min", "minutes", "minute", "hour", "hours", "day", "days", "week", "weeks", "month",
  "months", "self", "led", "selfled", "one", "digital", "download", "product", "products", "book", "link", "here", "join",
]);
const MAX_TOPIC_WORDS = 4;

/** "people who buy courses and coaching on oily skin routine" (paid offers; "want" for freebies only), from the offers' kinds and title words; "" with no offers. */
export function deriveAudience(offers: Offer[]): string {
  if (!offers.length) return "";
  const paid = offers.filter(o => o.kind !== "freebie");
  const kinds = [...new Set((paid.length ? paid : offers).map(o => AUDIENCE_KIND[o.kind]))].slice(0, 2);
  const topic: string[] = [];
  for (const o of offers) {
    for (const w of nameWords(o.title.replace(/\([^)]*\)/g, " "))) {
      if (TITLE_STOP.has(w) || /^\d/.test(w) || w.length < 3 || topic.includes(w)) continue;
      if (topic.length < MAX_TOPIC_WORDS) topic.push(w);
    }
  }
  const what = kinds.join(" and ");
  const verb = paid.length ? "buy" : "want";
  return topic.length ? `people who ${verb} ${what} on ${topic.join(" ")}` : `people who ${verb} ${what} from them`;
}

// ---- A's writing samples (D38 follow-up) ----
// Your voice needs text A wrote. The model picks passages from A's linked pages, but Readability
// drops a store's bio and Instagram or YouTube pages are JS shells, so code also takes: the
// store's bio and product descriptions (the creator's own copy, in any person), and first-person
// passages from A's other pages and newsletter posts. Every sample is a span of one of A's own
// page texts; nothing is rewritten.

export type SampleCandidate = StyleSource & { text: string; model?: boolean };

const MIN_SAMPLE = 40;
const MAX_SAMPLE = 400;
const MAX_SAMPLES = 8;
const PER_PAGE = 4;          // so one long post doesn't fill every slot
const MAX_SENTENCES = 3;

const FIRST_PERSON = /\b(?:I|I['’](?:m|ve|ll|d)|[Mm]e|[Mm]y|[Mm]ine|[Mm]yself|[Ww]e|[Ww]e['’](?:re|ve|ll|d)|[Oo]urs?|us)\b/;
const BOILERPLATE = /cookie|privacy|terms (?:of|and) (?:service|use)|all rights reserved|©|\bcopyright\b|javascript|your browser|powered by|skip to|\bsign (?:in|up)\b|\blog ?in\b|accept all|unsubscribe|by subscribing|deliver this file right to your inbox|try \d+ days free/i;
const NAV = /(?:\s[|·•»]\s.*){2,}/;
const LINKY = /https?:\/\/|www\.|\]\(|!\[|\S@\S+\.\w/;
const OTHER_VOICE = /["“”]|\b(?:says|said)\b/i;   // a quote or a testimonial is someone else talking

export const isFirstPerson = (s: string) => FIRST_PERSON.test(s);

/** A passage worth showing the writer: 40-400 characters, a real sentence, no boilerplate, links or other voices. */
export function isCleanSample(s: string): boolean {
  const t = s.trim();
  return t.length >= MIN_SAMPLE && t.length <= MAX_SAMPLE && /[a-z]/.test(t) && t.split(/\s+/).length >= 5 &&
    !BOILERPLATE.test(t) && !NAV.test(t) && !LINKY.test(t) && !OTHER_VOICE.test(t);
}

// A line without its markdown lead ("#### ", "* ", "> "), which Jina's text keeps.
const unlead = (line: string) => line.replace(/^(?:[#>*-]+\s+)+/, "").trim();

/** First-person passages (1-3 whole sentences of one line, 40-400 characters) from one of A's page texts. */
export function firstPersonPassages(text: string, src: StyleSource): SampleCandidate[] {
  const out: SampleCandidate[] = [];
  for (const raw of text.split("\n")) {
    const sentences = unlead(raw).split(/(?<=[.!?…])\s+/).filter(Boolean);
    for (let i = 0; i < sentences.length;) {
      let j = i + 1;
      while (j < sentences.length && j - i < MAX_SENTENCES && sentences.slice(i, j + 1).join(" ").length <= MAX_SAMPLE) j++;
      const p = sentences.slice(i, j).join(" ");
      if (isFirstPerson(p) && isCleanSample(p)) out.push({ ...src, text: p });
      i = j;
    }
  }
  return out;
}

/**
 * The store's bio (the line under the display name) and the other blocks' descriptions, as
 * fetchPage read the storefront with keepShort. Titles, prices, the display name, repeated lines
 * (each button is written twice) and Stan's template text are skipped.
 */
export function storeSamples(page: Pick<Page, "title" | "text" | "links">, store: string): SampleCandidate[] {
  const { name, offers } = parseStorefront(page, store);
  const lines = linesOf(page.text).map(l => ({ ...l, text: unlead(l.text) }));
  const counts = new Map<string, number>();
  for (const l of lines) counts.set(l.text.toLowerCase(), (counts.get(l.text.toLowerCase()) ?? 0) + 1);
  const titles = new Set(offers.map(o => o.title.toLowerCase()));
  const firstCard = lines.findIndex(l => titles.has(l.text.toLowerCase()) || isPriceLine(l));
  const bio = name ? lines.findIndex(l => l.text.toLowerCase() === name.toLowerCase()) + 1 : 0;
  const url = storefrontUrl([store]) ?? store;
  return lines.flatMap((l, i): SampleCandidate[] => {
    const t = l.text;
    if (counts.get(t.toLowerCase())! > 1 || isPriceLine(l) || titles.has(t.toLowerCase()) || /\[.*\]/.test(t)) return [];
    if (name && t.toLowerCase() === name.toLowerCase()) return [];
    return isCleanSample(t) ? [{ url, kind: i === bio && (firstCard < 0 || i < firstCard) ? "bio" : "offer", text: t }] : [];
  });
}

const sampleKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * At most 8 samples, first-person ones first (the model's picks ahead of code's within each), at
 * most 4 per page, without duplicates (one sample inside another counts as a duplicate).
 */
export function pickStyleSamples(cands: SampleCandidate[]): { samples: string[]; sources: StyleSource[] } {
  const score = (c: SampleCandidate) => (isFirstPerson(c.text) ? 2 : 0) + (c.model ? 1 : 0);
  const ranked = cands.map((c, i) => ({ c, i })).sort((a, b) => score(b.c) - score(a.c) || a.i - b.i).map(x => x.c);
  const keys: string[] = [];
  const perPage = new Map<string, number>();
  const samples: string[] = [], sources: StyleSource[] = [];
  for (const c of ranked) {
    const text = c.text.trim(), k = sampleKey(text);
    if (samples.length >= MAX_SAMPLES || !isCleanSample(text) || (perPage.get(c.url) ?? 0) >= PER_PAGE) continue;
    if (keys.some(x => x.includes(k) || k.includes(x))) continue;
    keys.push(k);
    perPage.set(c.url, (perPage.get(c.url) ?? 0) + 1);
    samples.push(text);
    sources.push({ url: c.url, kind: c.kind });
  }
  return { samples, sources };
}

// ---- A's newsletter ----

/** The page listing A's newsletter posts, from A's own URLs: <h>.substack.com/archive, a Beehiiv home, a Medium profile. */
export function newsletterIndex(ownUrls: string[]): string | undefined {
  for (const url of ownUrls) {
    const u = parse(url);
    if (!u) continue;
    const host = bareHost(u);
    const sub = host.match(/^([a-z0-9-]+)\.substack\.com$/);
    if (sub && sub[1] !== "www") return `https://${host}/archive`;
    if (/^[a-z0-9-]+\.beehiiv\.com$/.test(host) || (/^[a-z0-9-]+\.medium\.com$/.test(host) && host !== "www.medium.com")) return `https://${host}/`;
    const at = host === "medium.com" ? u.pathname.split("/").filter(Boolean)[0] : undefined;
    if (at?.startsWith("@") && HANDLE.test(at.slice(1))) return `https://medium.com/${at}`;
  }
  return undefined;
}

/** Up to `max` post URLs of the newsletter at `index`, in order, from a list of links (same publication only). */
export function postLinks(links: string[], index: string, max = 2): string[] {
  const idx = parse(index);
  if (!idx) return [];
  const host = bareHost(idx), at = idx.pathname.split("/").filter(Boolean)[0];
  const out: string[] = [];
  for (const link of links) {
    const u = parse(link);
    if (!u || bareHost(u) !== host) continue;
    const parts = u.pathname.split("/").filter(Boolean);
    const isPost = host === "medium.com"
      ? parts.length === 2 && parts[0].toLowerCase() === at?.toLowerCase() && /-[0-9a-f]{8,}$/.test(parts[1])
      : host.endsWith(".medium.com")
        ? parts.length === 1 && /-[0-9a-f]{8,}$/.test(parts[0])
        : parts.length === 2 && parts[0] === "p";
    const clean = `https://${host}/${parts.join("/")}`;
    if (isPost && !out.includes(clean)) out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}
