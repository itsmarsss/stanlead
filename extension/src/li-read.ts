// LinkedIn Scout's page side and its guardrails (D54), pure so they're tested on fixtures in Node.
// Scout reads the user's own LinkedIn in her own browser: her connections list, a target's
// profile, and the people-search results LinkedIn shows for "N mutual connections". The only
// things it may do on a page are read it, scroll its list, and press the page's own
// "Show more results" or "Next" button (D59: as real input over CDP, at the point this file found
// and checked; li-drive.ts). It never types, never presses anything else (Connect,
// Message, Follow, …) and never opens messaging, notifications, settings or jobs.
import { clean, isMutualsList, ownPhoto, parseMutuals, readMutualCards, visibleText, type MutualCard } from "./extract";
import { detectWall, type Wall } from "./scout-plan";
import { TEST_MODE } from "./test-mode";

/** https://www.linkedin.com (the real-Chrome test build points it at a local fixture, D59). */
export const LI_ORIGIN = TEST_MODE?.liOrigin ?? "https://www.linkedin.com";
export const CONNECTIONS_URL = `${LI_ORIGIN}/mynetwork/invite-connect/connections/`;

/** One person LinkedIn showed: their name, headline, location, /in/ profile url and own photo (D62). */
export interface LiPerson { name: string; headline?: string; location?: string; url: string; photo?: string }

// ---- Where Scout may go ----

const FORBIDDEN = /^\/(?:messaging|notifications|settings|psettings|mypreferences|jobs?|feed|sales|talent|premium|learning|post|posts|share|groups|events|company|school|games|help|legal|login|signup|uas|checkpoint|authwall)(?:\/|$)/i;

/** Her own 1st-degree people search (D59): the sync's second way through her connections, page by page. */
const FIRST_DEGREE = { network: '["F"]', origin: "MEMBER_PROFILE_CANNED_SEARCH" };
/** LinkedIn shows at most 100 pages of a search. */
export const MAX_SEARCH_PAGE = 100;
export const firstDegreeSearchUrl = (page: number) =>
  `${LI_ORIGIN}/search/results/people/?${new URLSearchParams({ ...FIRST_DEGREE, page: String(Math.max(1, Math.floor(page))) }).toString()}`;

/** Exactly network=["F"], origin MEMBER_PROFILE_CANNED_SEARCH (or none) and a page 1–100: nothing broader. */
function isFirstDegreeSearch(p: URLSearchParams): boolean {
  for (const k of p.keys()) if (k !== "network" && k !== "origin" && k !== "page") return false;
  if (p.getAll("network").length !== 1 || p.get("network") !== FIRST_DEGREE.network) return false;
  if (p.has("origin") && (p.getAll("origin").length !== 1 || p.get("origin") !== FIRST_DEGREE.origin)) return false;
  if (p.has("page")) {
    const n = p.getAll("page");
    if (n.length !== 1 || !/^[1-9]\d{0,2}$/.test(n[0]) || Number(n[0]) > MAX_SEARCH_PAGE) return false;
  }
  return true;
}

/**
 * Whether Scout may open this url: https://www.linkedin.com and exactly one of her connections
 * list, a profile's top page (/in/{slug}/), or a people search (by keywords, the "connections
 * of" filter behind "N mutual connections", or her own 1st degree with no keywords, D59).
 * Everything else is refused, with why.
 */
export function allowedLinkedInUrl(raw: string): { ok: true; kind: "connections" | "profile" | "search" } | { ok: false; why: string } {
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, why: "not a url" }; }
  if (u.origin !== LI_ORIGIN) return { ok: false, why: `${u.protocol === "https:" ? u.host : u.origin} is not ${new URL(LI_ORIGIN).host}` };
  if (u.username || u.password) return { ok: false, why: "credentials in url" };
  const path = u.pathname;
  if (FORBIDDEN.test(path)) return { ok: false, why: `Scout never opens ${path.split("/")[1]}` };
  if (/^\/mynetwork\/invite-connect\/connections\/?$/.test(path)) return { ok: true, kind: "connections" };
  if (/^\/in\/[^/]+\/?$/.test(path)) return { ok: true, kind: "profile" };
  if (/^\/search\/results\/people\/?$/.test(path)) {
    const p = u.searchParams;
    if (p.has("keywords") || p.has("facetConnectionOf") || p.has("connectionOf") || isFirstDegreeSearch(p)) return { ok: true, kind: "search" };
    return { ok: false, why: "a people search with no keywords or connections filter" };
  }
  return { ok: false, why: `Scout doesn't open ${path}` };
}

/** The people search Scout opens to find a target's profile: "{name} {org}". */
export const peopleSearchUrl = (name: string, org?: string) =>
  `${LI_ORIGIN}/search/results/people/?keywords=${encodeURIComponent([name, org].filter(Boolean).join(" "))}&origin=GLOBAL_SEARCH_HEADER`;

/** https://www.linkedin.com/in/{slug}/, without tracking, or undefined when it isn't a profile url. */
export function profileUrl(href: string, base: string = LI_ORIGIN): string | undefined {
  try {
    const u = new URL(href, base);
    const seg = u.pathname.split("/").filter(Boolean);
    return /(^|\.)linkedin\.com$/.test(u.hostname) && seg[0] === "in" && seg[1] ? `${LI_ORIGIN}/in/${seg[1]}/` : undefined;
  } catch { return undefined; }
}

/** A name, compared: lowercase, no accents, no credentials after a comma ("Cole Ashworth, MBA"). */
export const normName = (s: string) => s.split(",")[0].toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

// ---- Walls ----

const LI_WALL_TITLE = /^(?:linkedin login|sign in|sign up|join linkedin|security verification|security check)\b|\b(?:security verification|unusual activity)\b/i;
const LI_WALL_TEXT = /\b(?:unusual activity|security verification|quick security check|let'?s do a quick security check|verify (?:your identity|it'?s you)|your account (?:has been|is) (?:temporarily )?restricted|sign in to (?:view|see|continue)|join now to see)\b/i;

/**
 * A page Scout must stop at: the general walls (login, captcha, rate limit), and LinkedIn's own
 * ("unusual activity", "security verification", a sign-in page or a restricted account). Walls
 * are short pages, so the text check is on the top of a short page; the title check is anywhere.
 */
export function detectLinkedInWall(r: { url: string; title: string; text: string }): Wall | null {
  const general = detectWall(r);
  if (general) return general;
  if (LI_WALL_TITLE.test(r.title.trim())) return { kind: "captcha", why: "LinkedIn's sign-in or security check" };
  if (LI_WALL_TEXT.test(r.text.slice(0, 1_500)) && r.text.length < 4_000) return { kind: "captcha", why: "LinkedIn's sign-in or security check" };
  return null;
}

// ---- What a page shows ----

const MAX_NAME = 100, MAX_HEADLINE = 300;
const NOT_A_HEADLINE = /^(?:connected (?:on|\d)|message|connect|follow|pending|remove connection|more|·|•|\d+(?:st|nd|rd|th)\+?)/i;

/** The text lines of an element, as a reader sees them. */
const linesOf = (el: Element) => visibleText(el).split(/\n+/).map(l => clean(l)).filter(Boolean);

/**
 * Her connections list (/mynetwork/invite-connect/connections/): every visible card's name,
 * headline and profile url. Works on the card classes LinkedIn has used (mn-connection-card) and,
 * failing those, on the card's own text lines (name first, then the headline).
 */
export function readConnectionCards(doc: Document, href: string): LiPerson[] {
  const root = doc.querySelector("main") ?? doc.body;
  const out: LiPerson[] = [];
  const seen = new Set<string>();
  for (const a of Array.from(root?.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]') ?? [])) {
    const url = profileUrl(a.getAttribute("href") ?? "", href);
    if (!url || seen.has(url)) continue;
    const card = a.closest("li") ?? a.closest("[data-view-name], article") ?? a.parentElement;
    if (!card) continue;
    const named = card.querySelector('[class*="card__name"], [class*="__name"]');
    const lines = linesOf(card).filter(l => !/^view .+[’']s profile$/i.test(l));
    const name = clean(named?.textContent, MAX_NAME)
      || clean(a.querySelector('[aria-hidden="true"]')?.textContent, MAX_NAME)
      || lines[0] || clean(card.querySelector("img[alt]")?.getAttribute("alt"), MAX_NAME);
    if (!name || /^linkedin member$/i.test(name) || name.length > MAX_NAME) continue;
    const sub = card.querySelector('[class*="occupation"], [class*="subtitle"], [class*="headline"]');
    const headline = clean(sub?.textContent, MAX_HEADLINE)
      || lines.find(l => l !== name && !l.startsWith(name) && !NOT_A_HEADLINE.test(l)) || "";
    seen.add(url);
    const photo = ownPhoto(card, name, url, href);
    out.push({ name, url, ...(headline ? { headline: clean(headline, MAX_HEADLINE) } : {}), ...(photo ? { photo } : {}) });
  }
  return out;
}

/**
 * How many people the page says there are: "1,234 connections" at the top of her connections list,
 * "About 1,200 results" on a search. Undefined when it doesn't say.
 */
export function shownTotal(doc: Document, kind: "connections" | "search"): number | undefined {
  const root = doc.querySelector("main") ?? doc.body;
  if (!root) return undefined;
  const re = kind === "connections" ? /^([\d,.]+)\s+connections?$/i : /^(?:about\s+)?([\d,.]+)\s+results?$/i;
  for (const el of Array.from(root.querySelectorAll("h1, h2, h3, header"))) {
    const m = clean(el.textContent).match(re);
    if (m) return Number(m[1].replace(/[,.]/g, ""));
  }
  return undefined;
}

/** People-search results (a keyword search, or "connections of" behind "N mutual connections"). */
export function readResultCards(doc: Document, href: string): LiPerson[] {
  return readMutualCards(doc, href).flatMap((c: MutualCard) => {
    const url = c.url && profileUrl(c.url, href);
    return url ? [{ name: c.name, url, ...(c.headline ? { headline: c.headline } : {}), ...(c.location ? { location: c.location } : {}), ...(c.photo ? { photo: c.photo } : {}) }] : [];
  });
}

/** A profile's top card as Scout reads it. */
export interface ProfileRead {
  name: string;
  mutualCount?: number;
  mutualsUrl?: string;
  /**
   * The names the profile's mutuals line shows ("X, Y and 12 other mutual connections"): a HINT
   * only, never the list. The list is the people search behind the link, read card by card.
   */
  mutualHint?: string[];
  /** The profile's own photo (D62). */
  photo?: string;
}

/** A profile's top card: the name, and the "N mutual connections" link when LinkedIn shows one. */
export function readProfile(doc: Document, href: string): ProfileRead {
  const main = doc.querySelector("main") ?? doc.body;
  const name = clean(main?.querySelector("h1")?.textContent, MAX_NAME);
  let mutualCount: number | undefined, mutualsUrl: string | undefined, hint: string[] = [];
  for (const a of Array.from(main?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])) {
    let u: URL;
    try { u = new URL(a.getAttribute("href") ?? "", href); } catch { continue; }
    if (!isMutualsList(u)) continue;
    const r = parseMutuals(clean(a.textContent).replace(/\s*\.\s*$/, ""));
    mutualsUrl = u.href;
    mutualCount = r.count;
    hint = r.names;
    break;
  }
  const photo = main && name ? ownPhoto(main, name, href, href) : undefined;
  return { name, ...(mutualCount !== undefined ? { mutualCount } : {}), ...(mutualsUrl ? { mutualsUrl } : {}), ...(hint.length ? { mutualHint: hint } : {}), ...(photo ? { photo } : {}) };
}

// ---- The only two controls Scout may press ----

export type Control = "show-more" | "next";
const CONTROL_TEXT: Record<Control, string> = { "show-more": "show more results", next: "next" };
// Anything that acts on someone: never pressed, whatever its text says.
const ACTS = /\b(?:connect|message|follow|invite|withdraw|remove|pending|send|endorse|like|react|comment|repost|share|apply|save|block|report|unfollow|accept|ignore)\b/i;

const isButton = (el: Element) => el.tagName === "BUTTON" || el.getAttribute("role") === "button";
const disabled = (el: Element) => el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true";

/**
 * The page's own "Show more results" or "Next" button, or why there is none. It must be a button
 * (by tag or role), enabled, its visible text exactly that label (or, for Next, its aria-label
 * exactly "Next"), and nothing about it may name an action on a person.
 */
export function findControl(doc: Document, which: Control): { el: HTMLElement } | { why: string } {
  const want = CONTROL_TEXT[which];
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('button, [role="button"]'))) {
    if (!isButton(el) || disabled(el)) continue;
    const text = clean(el.textContent).toLowerCase();
    const label = clean(el.getAttribute("aria-label")).toLowerCase();
    if (!(text === want || (which === "next" && label === want && (!text || text === want)))) continue;
    if (label && label !== want) continue;
    if (ACTS.test(text) || ACTS.test(label) || ACTS.test(el.getAttribute("data-control-name") ?? "")) continue;
    return { el };
  }
  return { why: `no "${which === "next" ? "Next" : "Show more results"}" button on this page` };
}

// ---- Where the list scrolls (D59) ----

/** What the page script needs of the window; a test passes a stub. */
export interface LiWin {
  scrollBy(x: number, y: number): void;
  innerHeight: number;
  innerWidth?: number;
  getComputedStyle?(el: Element): { overflowY: string };
}

/** Where the list is and how far down it is: the CDP driver wheels at (x, y) and watches count/last grow. */
export interface Measure {
  /** A point inside the list's scroll container, in the viewport. */
  x: number; y: number;
  /** One scroll's distance: most of the container's visible height. */
  step: number;
  top: number;
  atBottom: boolean;
  /** Profile links on the page, and the last one's href: the list grew when either changed. */
  count: number;
  last: string;
}

const scrolls = (el: Element, win: LiWin) => {
  const oy = (win.getComputedStyle?.(el) ?? (el as HTMLElement).style ?? { overflowY: "" }).overflowY;
  return (oy === "auto" || oy === "scroll" || oy === "overlay") && el.scrollHeight > el.clientHeight + 4;
};

const pageScroller = (doc: Document) => doc.scrollingElement ?? doc.documentElement;
const profileLinks = (doc: Document) => Array.from((doc.querySelector("main") ?? doc.body)?.querySelectorAll<HTMLAnchorElement>('a[href*="/in/"]') ?? []);

/**
 * The element that scrolls the list: the nearest scrollable ancestor of the page's last profile
 * link (LinkedIn has put lists in a nested container, so the window may not move at all), else the page.
 */
export function scrollContainer(doc: Document, win: LiWin): Element {
  const page = pageScroller(doc);
  const from = profileLinks(doc).at(-1) ?? doc.querySelector("main");
  for (let el = from?.parentElement ?? null; el && el !== page && el !== doc.body; el = el.parentElement) {
    if (scrolls(el, win)) return el;
  }
  return page;
}

export function measure(doc: Document, win: LiWin): Measure {
  const el = scrollContainer(doc, win);
  const page = el === pageScroller(doc);
  const vh = win.innerHeight, vw = win.innerWidth ?? 1_000;
  const r = page ? { top: 0, bottom: vh, left: 0, right: vw } : el.getBoundingClientRect();
  const top = Math.max(0, r.top), bottom = Math.max(top, Math.min(vh, r.bottom));
  const left = Math.max(0, r.left), right = Math.max(left, Math.min(vw, r.right));
  const links = profileLinks(doc);
  const height = page ? vh : el.clientHeight;
  return {
    x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2),
    step: Math.max(200, Math.round((bottom - top || height) * 0.85)),
    top: Math.round(el.scrollTop), atBottom: el.scrollTop + height >= el.scrollHeight - 4,
    count: links.length, last: links.at(-1)?.getAttribute("href") ?? "",
  };
}

// ---- The page script's one entry point ----

export type PageCmd =
  | { op: "read" }
  | { op: "scroll"; to?: "bottom" }
  | { op: "click"; control: Control }
  | { op: "measure" }
  | { op: "locate"; control: Control };
export interface PageRead {
  url: string; title: string; text: string; kind: "connections" | "profile" | "search" | "other";
  connections: LiPerson[]; results: LiPerson[]; profile?: ProfileRead;
  controls: { showMore: boolean; next: boolean };
  /** How many people the page says there are ("1,234 connections", "About 1,200 results"). */
  total?: number;
}
export type PageReply = ({ ok: true } & (PageRead | { scrolled: true; grew?: boolean; atBottom?: boolean } | { clicked: Control } | { measure: Measure } | { at: { x: number; y: number }; control: Control })) | { ok: false; why: string };

const OPS = new Set(["read", "scroll", "click", "measure", "locate"]);
const CONTROLS = new Set<Control>(["show-more", "next"]);

/**
 * The control a click or locate may press here, or why not: only "Show more results" on her
 * connections list and "Next" on a people search, found by findControl's rules.
 */
function pressable(doc: Document, kind: string, control: Control): { el: HTMLElement } | { why: string } {
  if (!CONTROLS.has(control)) return { why: "Scout only presses Show more results or Next" };
  if (control === "show-more" && kind !== "connections") return { why: "Show more results is only pressed on your connections list" };
  if (control === "next" && kind !== "search") return { why: "Next is only pressed on search results" };
  return findControl(doc, control);
}

/**
 * What the page script does for one command. Only these ops exist, and only on a page Scout may be
 * on: read what the page shows; measure where the list scrolls (read only); scroll the list down
 * one screen (or to its bottom); locate the page's own "Show more results" (on her connections
 * list) or "Next" (on a people search), scrolled into view, for a real click at that point (D59),
 * only when nothing covers it; or press it from the page. Anything else is refused and nothing happens.
 */
export function pageCommand(doc: Document, href: string, win: LiWin, cmd: PageCmd): PageReply {
  if (!cmd || !OPS.has(cmd.op)) return { ok: false, why: `Scout doesn't ${String((cmd as { op?: unknown })?.op ?? "do that")} on pages` };
  const here = allowedLinkedInUrl(href);
  if (cmd.op === "read") {
    const kind = here.ok ? here.kind : "other";
    const text = visibleText(doc.querySelector("main") ?? doc.body ?? doc.documentElement).split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n").slice(0, 4_000);
    const total = kind === "connections" || kind === "search" ? shownTotal(doc, kind) : undefined;
    return {
      ok: true, url: href, title: clean(doc.title, 300), text, kind,
      connections: kind === "connections" ? readConnectionCards(doc, href) : [],
      results: kind === "search" ? readResultCards(doc, href) : [],
      ...(kind === "profile" ? { profile: readProfile(doc, href) } : {}),
      controls: { showMore: kind === "connections" && "el" in findControl(doc, "show-more"), next: kind === "search" && "el" in findControl(doc, "next") },
      ...(total !== undefined ? { total } : {}),
    };
  }
  if (!here.ok) return { ok: false, why: `Scout only acts on its own LinkedIn pages (${here.why})` };
  if (cmd.op === "measure") return { ok: true, measure: measure(doc, win) };
  if (cmd.op === "scroll") {
    // The page-script fallback (no debugger): the window, and the list's own container when it has
    // one. In a background tab this moves the list, but LinkedIn's lazy loading may never run.
    const el = scrollContainer(doc, win);
    const inner = el !== pageScroller(doc);
    const step = Math.max(200, Math.round(win.innerHeight * 0.9));
    if (cmd.to === "bottom") { if (inner) el.scrollTop = el.scrollHeight; win.scrollBy(0, doc.documentElement.scrollHeight); }
    else { if (inner) el.scrollTop += step; win.scrollBy(0, step); }
    return { ok: true, scrolled: true };
  }
  const found = pressable(doc, here.kind, cmd.control);
  if (!("el" in found)) return { ok: false, why: found.why };
  if (cmd.op === "locate") {
    found.el.scrollIntoView?.({ block: "center", inline: "nearest" });
    const r = found.el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    if (r.width < 1 || r.height < 1 || y < 0 || y > win.innerHeight) return { ok: false, why: "the button isn't on screen" };
    // A real click lands on whatever is at that point: only when that is the button itself.
    const hit = doc.elementFromPoint?.(x, y);
    if (!hit || !(hit === found.el || found.el.contains(hit))) return { ok: false, why: "something covers the button" };
    return { ok: true, at: { x, y }, control: cmd.control };
  }
  found.el.click();
  return { ok: true, clicked: cmd.control };
}

