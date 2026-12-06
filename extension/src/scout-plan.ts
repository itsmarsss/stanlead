// Browser Scout's rules, pure so they're tested (D52): which saved urls it may visit, in what
// order, how fast, and when a page means "stop" (a login wall, a captcha, a rate limit).
import type { CrmPerson } from "./api";
import type { VisibleRead } from "./extract";

/** Sites whose terms forbid automated browsing. Blocked unless the user allows one in Options. */
export const BLOCKED_SITES = {
  linkedin: { label: "LinkedIn", hosts: ["linkedin.com"] },
  instagram: { label: "Instagram", hosts: ["instagram.com"] },
  x: { label: "X (Twitter)", hosts: ["x.com", "twitter.com"] },
  tiktok: { label: "TikTok", hosts: ["tiktok.com"] },
  facebook: { label: "Facebook", hosts: ["facebook.com", "fb.com"] },
} as const;
export type BlockedSite = keyof typeof BLOCKED_SITES;
export type SiteAllow = Partial<Record<BlockedSite, boolean>>;

export const TOS_WARNING = "This site's terms forbid automated browsing; your account could be restricted. StanLead can't protect you from that.";

export const MAX_PAGES = 30;
export const MIN_GAP_MS = 6_000;
export const MAX_GAP_MS = 10_000;

export interface QueueItem { personKey: string; name: string; url: string }

const hostOf = (url: string) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\.|^m\./, ""); } catch { return ""; } };

/** Which blocked site a url is on, or null for the open web. */
export function blockedSiteOf(url: string): BlockedSite | null {
  const h = hostOf(url);
  for (const [k, v] of Object.entries(BLOCKED_SITES) as [BlockedSite, (typeof BLOCKED_SITES)[BlockedSite]][]) {
    if (v.hosts.some(d => h === d || h.endsWith(`.${d}`))) return k;
  }
  return null;
}

/** A public http(s) page on a named host: no localhost, bare IPs, or browser-internal schemes. */
export function isPublicPage(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const h = u.hostname.toLowerCase();
  return h.includes(".") && !/^[\d.]+$/.test(h) && !h.includes(":") && !h.endsWith(".local") && !h.endsWith(".internal") && h !== "localhost";
}

const canon = (url: string) => { try { const u = new URL(url); u.hash = ""; return u.href.replace(/\/$/, ""); } catch { return url; } };

/**
 * The pages to visit: each saved person's public urls, minus blocked sites the user hasn't
 * allowed, people least recently seen first, taken round-robin (one page per person per round)
 * so a 30-page session reaches as many people as it can. Each url once.
 */
export function buildQueue(people: Pick<CrmPerson, "personKey" | "name" | "urls" | "lastSeen">[], allow: SiteAllow = {}, max = MAX_PAGES): QueueItem[] {
  const seen = new Set<string>();
  const lists = [...people]
    .sort((a, b) => Number(a.lastSeen) - Number(b.lastSeen) || a.personKey.localeCompare(b.personKey))
    .map(p => (p.urls ?? []).filter(u => {
      if (!isPublicPage(u)) return false;
      const site = blockedSiteOf(u);
      if (site && !allow[site]) return false;
      const k = canon(u);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).map(url => ({ personKey: p.personKey, name: p.name, url })));
  const out: QueueItem[] = [];
  for (let round = 0; out.length < max && lists.some(l => l.length > round); round++) {
    for (const l of lists) if (l[round] && out.length < max) out.push(l[round]);
  }
  return out;
}

/**
 * The host patterns Chrome must allow to read these pages: each site with its subdomains, over
 * https and http ("https://*.cole.dev/*", "http://*.cole.dev/*"), so the usual redirects (to www.,
 * to https) still read. Explicit schemes, never "*://": chrome.permissions.request only grants
 * patterns inside the manifest's optional_host_permissions ("https://*\/*", "http://*\/*"), and
 * "*://" isn't one of them, so Chrome threw "Only permissions specified in the manifest may be
 * requested" and Scout never started.
 */
export function originsFor(queue: Pick<QueueItem, "url">[]): string[] {
  const hosts = [...new Set(queue.map(q => hostOf(q.url)).filter(Boolean))];
  return hosts.flatMap(h => [`https://*.${h}/*`, `http://*.${h}/*`]);
}

/**
 * What the panel says about the plan. When there's nothing to scout it says why, plainly: no one
 * saved under this link, or only social-site links (which Scout skips), or no public web page.
 */
export function planMessage(people: Pick<CrmPerson, "urls">[], queue: QueueItem[], ctx: { owner: string; base: string; allow?: SiteAllow }): string {
  if (queue.length) {
    const who = new Set(queue.map(q => q.personKey)).size;
    const sites = new Set(queue.map(q => hostOf(q.url))).size;
    return `${queue.length} page${queue.length === 1 ? "" : "s"} for ${who} of your ${people.length} saved ${people.length === 1 ? "person" : "people"}, on ${sites} site${sites === 1 ? "" : "s"}${queue.length >= MAX_PAGES ? ` (the ${MAX_PAGES}-page cap)` : ""}.`;
  }
  if (!people.length) return `Nothing to scout: no one is saved under ${ctx.owner} on ${ctx.base}. Save someone with the popup first, or check that Your StanLead link in Options is the one you save with.`;
  const allow = ctx.allow ?? {};
  const skipped = new Set<BlockedSite>();
  for (const p of people) for (const u of p.urls ?? []) { const site = blockedSiteOf(u); if (site && !allow[site] && isPublicPage(u)) skipped.add(site); }
  if (skipped.size) {
    const labels = [...skipped].map(k => BLOCKED_SITES[k].label);
    const list = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
    return `Nothing to scout: your saved people only have ${list} links, which Scout skips. Add a personal site or GitHub, or allow ${labels.length === 1 ? labels[0] : "those sites"} in Options.`;
  }
  return "Nothing to scout: none of your saved people has a public web page Scout can open. Add a personal site or GitHub link to someone you saved.";
}

/** The wait before the next page: 6–10 s, randomised. */
export const nextGap = (rand: number = Math.random()) => Math.round(MIN_GAP_MS + Math.min(Math.max(rand, 0), 1) * (MAX_GAP_MS - MIN_GAP_MS));

export type Wall = { kind: "login" | "captcha" | "rate-limit"; why: string };

const CAPTCHA = /\b(captcha|verify (?:that )?you(?:'| a)re (?:a )?human|are you a robot|unusual traffic from your (?:computer|network)|checking (?:if the site connection is secure|your browser)|press (?:&|and) hold)\b/i;
const RATE = /\b(429|too many requests|rate limit(?:ed)?(?: exceeded)?|you(?:'| a)re (?:being )?rate limited|slow down)\b/i;
const LOGIN_PATH = /\/(login|signin|sign-in|log-in|authwall|checkpoint|challenge|uas\/login|accounts\/login|i\/flow\/login)\b/i;
const LOGIN_TEXT = /\b(sign in|log in|login|sign up) (?:to (?:continue|view|see)|or (?:sign|join))|join (?:now )?to see|you must (?:be )?log(?:ged)? in|please (?:sign|log) in\b/i;

/**
 * Whether the page is a wall Scout must stop at: a captcha or bot check, a rate-limit page, or a
 * login wall (a login URL, a "Sign in" title, or a short page that asks to sign in). Ordinary
 * pages with a "Sign in" link in their header pass: the check is on the title, the URL and
 * pages too short to be the real thing.
 */
export function detectWall(r: Pick<VisibleRead, "url" | "title" | "text">): Wall | null {
  const title = r.title.trim(), head = r.text.slice(0, 2_000);
  if (/^(just a moment|attention required|security check|access denied|verify you are human|are you a robot|captcha)/i.test(title) || CAPTCHA.test(head) && r.text.length < 3_000)
    return { kind: "captcha", why: "a bot check or captcha" };
  if (RATE.test(title) || RATE.test(head) && r.text.length < 1_500) return { kind: "rate-limit", why: "a rate-limit page" };
  let path = "";
  try { path = new URL(r.url).pathname; } catch { /* keep "" */ }
  if (LOGIN_PATH.test(path)) return { kind: "login", why: "a login page" };
  if (/^(sign in|log in|login|sign up)\b/i.test(title) || LOGIN_TEXT.test(head) && r.text.length < 1_500)
    return { kind: "login", why: "a login wall" };
  return null;
}
