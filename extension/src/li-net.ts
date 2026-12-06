// Her LinkedIn graph's page side (D56), pure so it's tested on constructed fixtures in Node. Kept
// apart from li-read.ts (D54's reader) on purpose: the rules are the same, and its functions are
// reused, not changed.
// - networkSearchUrl: LinkedIn's people search for a keyword (an org, a school or a name) with the
//   2nd-degree ("S") or 3rd+ ("O") network filter.
// - readNetworkCards: each result card's OWN name, headline, location and profile url, from the
//   card's title only (exactly extract.ts's readMutualCards, the fix for names misread from insight
//   lines). The card's "X, Y & N other mutual connections" insight line is read too, but
//   only as the names of her 1st-degree connections who know that person (shared links), never as
//   more results, even when the names are links.
// - readOwnTopCard: her own profile's current company and school (the top card's buttons), the
//   seeds of onboarding's 2nd-degree indexing.
import { anchorName, clean, readMutualCards, visibleText } from "./extract";
import { allowedLinkedInUrl, findControl, LI_ORIGIN, normName, profileUrl } from "./li-read";

export type Degree = 2 | 3;
/** LinkedIn's network facet: F = 1st, S = 2nd, O = 3rd+. */
export const NETWORK_FACET: Record<1 | Degree, string> = { 1: "F", 2: "S", 3: "O" };
/** Her own profile: LinkedIn sends /in/me/ to it. */
export const OWN_PROFILE_URL = `${LI_ORIGIN}/in/me/`;

/** https://www.linkedin.com/search/results/people/?keywords=…&network=["S"]&origin=FACETED_SEARCH */
export function networkSearchUrl(keyword: string, degree: Degree): string {
  const k = keyword.replace(/\s+/g, " ").trim().slice(0, 100);
  if (k.length < 2) throw new Error("a keyword needs at least 2 characters");
  if (degree !== 2 && degree !== 3) throw new Error("degree is 2 or 3");
  const q = new URLSearchParams({ keywords: k, network: JSON.stringify([NETWORK_FACET[degree]]), origin: "FACETED_SEARCH" });
  return `${LI_ORIGIN}/search/results/people/?${q.toString()}`;
}

/** The degree a network-search url filters on, or undefined. */
export function searchDegree(url: string): 1 | Degree | undefined {
  try {
    const raw = new URL(url).searchParams.get("network");
    const f = raw ? (JSON.parse(raw) as unknown) : undefined;
    const v = Array.isArray(f) && f.length === 1 ? f[0] : undefined;
    return v === "F" ? 1 : v === "S" ? 2 : v === "O" ? 3 : undefined;
  } catch { return undefined; }
}

// ---- The insight line ----

const NAME_MAX = 100;
const INSIGHT = /^(?:(.+?),?\s+(?:&|and)\s+(\d[\d,]*)\s+other\s+mutual\s+connections?|(.+?)\s+(?:is\s+a\s+mutual\s+connection|are\s+mutual\s+connections)|(\d[\d,]*)\s+mutual\s+connections?)\.?$/i;

/**
 * "Ana de la Cruz, Cole Ashworth & 12 other mutual connections" → names + count. Also "X is a mutual
 * connection", "X and Y are mutual connections", "12 mutual connections". Anything else: no names.
 */
export function parseInsight(line: string): { names: string[]; count?: number } {
  const s = clean(line).replace(/\s+/g, " ");
  const m = s.match(INSIGHT);
  if (!m) return { names: [] };
  if (m[4]) return { names: [], count: Number(m[4].replace(/,/g, "")) };
  const list = m[1] ?? m[3] ?? "";
  const names = list.split(/\s*,\s*|\s+(?:&|and)\s+/).map(x => clean(x, NAME_MAX)).filter(x => x && /\p{L}/u.test(x) && x.split(/\s+/).length <= 6);
  return m[2] ? { names, count: names.length + Number(m[2].replace(/,/g, "")) } : { names, count: names.length };
}

// ---- Result cards ----

export interface Mutual { name: string; url?: string }
export interface NetworkCard {
  name: string; url: string; headline?: string; location?: string; org?: string;
  /** The degree the card's badge shows, when it shows one. */
  degree?: 1 | 2 | 3;
  /** Her 1st-degree connections the insight line names (never results). */
  mutuals: Mutual[];
  mutualCount?: number;
  /** The card's own photo (D62), never an insight-line avatar. */
  photo?: string;
}

const linesOf = (el: Element) => visibleText(el).split(/\n+/).map(l => clean(l)).filter(Boolean);
const BADGE = /^(?:[·•]\s*)?(1st|2nd|3rd\+?)(?:\s+degree connection)?$/i;
/** The elements LinkedIn has used for one result (as extract.ts's readMutualCards finds them). */
const CARD_SEL = 'li, [role="listitem"], [data-chameleon-result-urn], [data-view-name="search-entity-result-universal-template"], [data-view-name="people-search-result"], .entity-result';
/** A follower count after the insight line: "… mutual connections · 15,045 followers". */
const FOLLOWERS_TAIL = /\s*[·•]\s*\d[\d,.]*\s*[KkMm]?\s+followers?\s*$/i;
const MUTUAL_LINE = /\bmutual connections?\b/i;

/** The degree a badge text says ("• 2nd", "· 3rd+", "3rd+ degree connection"). */
const badgeDegree = (t: string): 1 | 2 | 3 | undefined => {
  const m = clean(t).match(BADGE);
  if (!m) return undefined;
  return m[1].startsWith("1") ? 1 : m[1].startsWith("2") ? 2 : 3;
};

/** The org in "Partner Manager at Shopify | Ecommerce" or "Current: Partner Manager at Shopify". */
export function orgOf(text: string | undefined): string | undefined {
  const m = (text ?? "").match(/\s(?:at|@)\s+(.+)$/i);
  const org = m ? clean(m[1].split(/\s+[|·•]\s+|\s+-\s+|,\s/)[0], 120) : "";
  return org && org.length >= 2 ? org : undefined;
}

/**
 * Every result card on a people search. The people are exactly readMutualCards' (extract.ts, the
 * D54 fix: ONE person per card, its title link only; names on the insight line, the facepile or a
 * follower line are never people). For each, from the same card: the badge's degree, the org (the
 * "Current:" summary, else the headline), and the insight line's names (her 1st-degree connections,
 * with their profile url when the line links them), which become shared links, never results.
 */
export function readNetworkCards(doc: Document, href: string): NetworkCard[] {
  const root = doc.querySelector("main") ?? doc.body;
  if (!root) return [];
  const anchors = Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]'));
  const out: NetworkCard[] = [];
  for (const c of readMutualCards(doc, href)) {
    const url = c.url && profileUrl(c.url, href);
    if (!url) continue;
    const title = anchors.find(a => profileUrl(a.getAttribute("href") ?? "", href) === url && anchorName(a) === c.name);
    const card = title?.closest(CARD_SEL) ?? title?.parentElement ?? null;
    const lines = card ? linesOf(card) : [];
    const badge = card ? Array.from(card.querySelectorAll("span")).find(e => !e.querySelector("span") && badgeDegree(e.textContent ?? "")) : undefined;
    const degree = badge ? badgeDegree(badge.textContent ?? "") : undefined;
    const summary = clean(card?.querySelector(".entity-result__summary")?.textContent) || lines.find(l => /^current:/i.test(l)) || "";
    const org = orgOf(summary.replace(/^current:\s*/i, "")) ?? orgOf(c.headline);
    const line = lines.map(l => l.replace(FOLLOWERS_TAIL, "")).find(l => MUTUAL_LINE.test(l) && !l.startsWith(c.name));
    const parsed = line ? parseInsight(line) : { names: [] as string[] };
    // A named mutual's url: a profile link in the card (not the card's own) whose name is that name.
    const linked = new Map(Array.from(card?.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]') ?? [])
      .map(a => [normName(anchorName(a) || clean(a.querySelector("img")?.getAttribute("alt"))), profileUrl(a.getAttribute("href") ?? "", href)] as const)
      .filter(([n, u]) => !!n && !!u && u !== url));
    const mutuals = parsed.names.filter(n => normName(n) !== normName(c.name)).map(n => {
      const u = linked.get(normName(n));
      return u ? { name: n, url: u } : { name: n };
    });
    out.push({
      name: c.name, url, mutuals, ...(degree ? { degree } : {}), ...(c.headline ? { headline: c.headline } : {}),
      ...(c.location ? { location: c.location } : {}), ...(org ? { org } : {}),
      ...(parsed.count !== undefined ? { mutualCount: parsed.count } : {}), ...(c.photo ? { photo: c.photo } : {}),
    });
  }
  return out;
}

// ---- Her own top card ----

/** Her current company and school, from her own profile's top-card buttons. */
export function readOwnTopCard(doc: Document): { name: string; orgs: string[]; schools: string[] } {
  const main = doc.querySelector("main") ?? doc.body;
  const name = clean(main?.querySelector("h1")?.textContent, NAME_MAX);
  const label = (prefix: string) => Array.from(main?.querySelectorAll(`[aria-label^="${prefix}"]`) ?? [])
    .map(e => clean(e.getAttribute("aria-label")?.slice(prefix.length).replace(/\.\s*Click.*$/i, ""), 120)).filter(Boolean);
  const uniq = (xs: string[]) => [...new Map(xs.map(x => [x.toLowerCase(), x])).values()].slice(0, 2);
  return { name, orgs: uniq(label("Current company:").map(s => s.trim())), schools: uniq(label("Education:").map(s => s.trim())) };
}

// ---- The page script's graph entry point ----

export interface NetworkRead {
  ok: true; url: string; title: string; text: string; kind: "search" | "profile" | "other";
  cards: NetworkCard[]; next: boolean; own?: { name: string; orgs: string[]; schools: string[] };
}

/** What the page script returns for "graph": read only, on a page Scout may be on; nothing is pressed. */
export function networkRead(doc: Document, href: string): NetworkRead | { ok: false; why: string } {
  const here = allowedLinkedInUrl(href);
  const kind = here.ok && (here.kind === "search" || here.kind === "profile") ? here.kind : "other";
  const text = visibleText(doc.querySelector("main") ?? doc.body ?? doc.documentElement).split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n").slice(0, 4_000);
  return {
    ok: true, url: href, title: clean(doc.title, 300), text, kind,
    cards: kind === "search" ? readNetworkCards(doc, href) : [],
    next: kind === "search" && "el" in findControl(doc, "next"),
    ...(kind === "profile" ? { own: readOwnTopCard(doc) } : {}),
  };
}
