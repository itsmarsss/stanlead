// A's handles, booking link and Stan Store offers from URLs and page text (dev/docs/05-pipeline.md
// § Step 1). Pure: code, not the LLM, decides which handles are A's, so A can be recognised later.
import type { Offer, OfferKind, Page } from "./types";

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
