// LinkedIn Scout's page side and its guardrails (D54), pure so they're tested on fixtures in Node.
// Scout reads the user's own LinkedIn in her own browser: her connections list, a target's
// profile, and the people-search results LinkedIn shows for "N mutual connections". The only
// things it may do on a page are read it, scroll it by one viewport, and press the page's own
// "Show more results" or "Next" button. It never types, never presses anything else (Connect,
// Message, Follow, …) and never opens messaging, notifications, settings or jobs.
import { clean, isMutualsList, parseMutuals, readMutualCards, visibleText, type MutualCard } from "./extract";
import { detectWall, type Wall } from "./scout-plan";

export const LI_ORIGIN = "https://www.linkedin.com";
export const CONNECTIONS_URL = `${LI_ORIGIN}/mynetwork/invite-connect/connections/`;

/** One person LinkedIn showed: their name, headline, location and /in/ profile url. */
export interface LiPerson { name: string; headline?: string; location?: string; url: string }

// ---- Where Scout may go ----

const FORBIDDEN = /^\/(?:messaging|notifications|settings|psettings|mypreferences|jobs?|feed|sales|talent|premium|learning|post|posts|share|groups|events|company|school|games|help|legal|login|signup|uas|checkpoint|authwall)(?:\/|$)/i;

/**
 * Whether Scout may open this url: https://www.linkedin.com and exactly one of her connections
 * list, a profile's top page (/in/{slug}/), or a people search (by keywords, or the "connections
 * of" filter behind "N mutual connections"). Everything else is refused, with why.
 */
export function allowedLinkedInUrl(raw: string): { ok: true; kind: "connections" | "profile" | "search" } | { ok: false; why: string } {
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, why: "not a url" }; }
  if (u.protocol !== "https:" || u.hostname !== "www.linkedin.com") return { ok: false, why: `${u.hostname} is not www.linkedin.com` };
  if (u.username || u.password) return { ok: false, why: "credentials in url" };
  const path = u.pathname;
  if (FORBIDDEN.test(path)) return { ok: false, why: `Scout never opens ${path.split("/")[1]}` };
  if (/^\/mynetwork\/invite-connect\/connections\/?$/.test(path)) return { ok: true, kind: "connections" };
  if (/^\/in\/[^/]+\/?$/.test(path)) return { ok: true, kind: "profile" };
  if (/^\/search\/results\/people\/?$/.test(path)) {
    const p = u.searchParams;
    if (p.has("keywords") || p.has("facetConnectionOf") || p.has("connectionOf")) return { ok: true, kind: "search" };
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
    out.push({ name, url, ...(headline ? { headline: clean(headline, MAX_HEADLINE) } : {}) });
  }
  return out;
}

/** People-search results (a keyword search, or "connections of" behind "N mutual connections"). */
export function readResultCards(doc: Document, href: string): LiPerson[] {
  return readMutualCards(doc, href).flatMap((c: MutualCard) => {
    const url = c.url && profileUrl(c.url, href);
    return url ? [{ name: c.name, url, ...(c.headline ? { headline: c.headline } : {}), ...(c.location ? { location: c.location } : {}) }] : [];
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
  return { name, ...(mutualCount !== undefined ? { mutualCount } : {}), ...(mutualsUrl ? { mutualsUrl } : {}), ...(hint.length ? { mutualHint: hint } : {}) };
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

// ---- The page script's one entry point ----

export type PageCmd = { op: "read" } | { op: "scroll" } | { op: "click"; control: Control };
export interface PageRead {
  url: string; title: string; text: string; kind: "connections" | "profile" | "search" | "other";
  connections: LiPerson[]; results: LiPerson[]; profile?: ProfileRead;
  controls: { showMore: boolean; next: boolean };
}
export type PageReply = ({ ok: true } & (PageRead | { scrolled: true } | { clicked: Control })) | { ok: false; why: string };

const OPS = new Set(["read", "scroll", "click"]);
const CONTROLS = new Set<Control>(["show-more", "next"]);

/**
 * What the page script does for one command. Only three ops exist, and only on a page Scout may be
 * on: read what the page shows; scroll down one viewport; press "Show more results" (on her
 * connections list) or "Next" (on a people search). Anything else is refused and nothing happens.
 */
export function pageCommand(doc: Document, href: string, win: { scrollBy(x: number, y: number): void; innerHeight: number }, cmd: PageCmd): PageReply {
  if (!cmd || !OPS.has(cmd.op)) return { ok: false, why: `Scout doesn't ${String((cmd as { op?: unknown })?.op ?? "do that")} on pages` };
  const here = allowedLinkedInUrl(href);
  if (cmd.op === "read") {
    const kind = here.ok ? here.kind : "other";
    const text = visibleText(doc.querySelector("main") ?? doc.body ?? doc.documentElement).split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n").slice(0, 4_000);
    return {
      ok: true, url: href, title: clean(doc.title, 300), text, kind,
      connections: kind === "connections" ? readConnectionCards(doc, href) : [],
      results: kind === "search" ? readResultCards(doc, href) : [],
      ...(kind === "profile" ? { profile: readProfile(doc, href) } : {}),
      controls: { showMore: kind === "connections" && "el" in findControl(doc, "show-more"), next: kind === "search" && "el" in findControl(doc, "next") },
    };
  }
  if (!here.ok) return { ok: false, why: `Scout only acts on its own LinkedIn pages (${here.why})` };
  if (cmd.op === "scroll") {
    win.scrollBy(0, Math.max(200, Math.round(win.innerHeight * 0.9)));
    return { ok: true, scrolled: true };
  }
  if (!CONTROLS.has(cmd.control)) return { ok: false, why: "Scout only presses Show more results or Next" };
  if (cmd.control === "show-more" && here.kind !== "connections") return { ok: false, why: "Show more results is only pressed on your connections list" };
  if (cmd.control === "next" && here.kind !== "search") return { ok: false, why: "Next is only pressed on search results" };
  const found = findControl(doc, cmd.control);
  if (!("el" in found)) return { ok: false, why: found.why };
  found.el.click();
  return { ok: true, clicked: cmd.control };
}
