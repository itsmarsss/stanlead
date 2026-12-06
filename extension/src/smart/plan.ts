// Smart Scout's rules, pure so they're tested (D53): the tasks a mission makes, the first page of
// each, what the extension will and won't do with the model's action, and the one-line transcript.
import { isSearchPage, refusedLink, searchUrl, unwrapSearchLink } from "../../../lib/agent-guard";
import type { CrmPerson } from "../api";
import { blockedSiteOf, BLOCKED_SITES, detectWall, isPublicPage, type SiteAllow, type Wall } from "../scout-plan";

export type Mission = "enrich" | "leads" | "connections";

export const MISSIONS: Record<Mission, string> = {
  enrich: "Enrich my people",
  leads: "Find leads for a goal",
  connections: "Find connections around my people",
};

export const MAX_TASKS = 3;
export const MAX_STEPS = 10;
export const MAX_ACTIONS = 40;
export const MIN_GAP_MS = 3_000;
export const MAX_GAP_MS = 6_000;
export const TEXT_MAX = 8_000;
export const LINKS_MAX = 60;
/** How far one "scroll" moves the text window: a little overlap so a sentence isn't cut in two. */
export const SCROLL_CHARS = 7_000;

export interface Task { mission: Mission; goal?: string; personKey?: string; name?: string; firstUrl: string }
export interface Link { i: number; text: string; href: string }
export interface Observation { url: string; title: string; text: string; links: Link[] }

/** The raw page the injected reader returns, before links are cleaned and numbered. */
export interface RawObservation { url: string; title: string; text: string; links: { text: string; href: string }[] }

type Person = Pick<CrmPerson, "personKey" | "name" | "org" | "headline" | "urls" | "lastSeen"> & { suggested?: boolean };

const quoted = (s: string) => `"${s.replace(/"/g, "")}"`;

/** Whether the agent may open a url at all: a public http(s) page, not on a site her policy blocks. */
export function siteBlock(url: string, allow: SiteAllow): string | null {
  if (!isPublicPage(url)) return "not a public web page";
  const site = blockedSiteOf(url);
  if (site && !allow[site]) return `${BLOCKED_SITES[site].label} is blocked by your site policy`;
  return null;
}

/**
 * The tasks for a session, at most MAX_TASKS. Enrich and connections: her saved people (never
 * the agent's own suggestions), stalest first, or the one she picked. Leads: `count` rounds on the
 * same goal. Each task starts on a page chosen by rule, not by the model: a search, or (for
 * connections) the person's own saved public page, where co-hosts and co-speakers are named.
 */
export function buildTasks(mission: Mission, people: Person[], o: { goal?: string; personKey?: string; count?: number; allow?: SiteAllow } = {}): Task[] {
  const n = Math.min(Math.max(o.count ?? 1, 1), MAX_TASKS);
  if (mission === "leads") {
    const goal = o.goal?.trim();
    return goal ? Array.from({ length: n }, () => ({ mission, goal, firstUrl: searchUrl(goal) })) : [];
  }
  const pool = people.filter(p => !p.suggested && (!o.personKey || p.personKey === o.personKey))
    .sort((a, b) => Number(a.lastSeen) - Number(b.lastSeen) || a.personKey.localeCompare(b.personKey))
    .slice(0, o.personKey ? 1 : n);
  return pool.map(p => {
    const own = mission === "connections" ? (p.urls ?? []).find(u => !siteBlock(u, o.allow ?? {})) : undefined;
    const q = mission === "enrich"
      ? `${quoted(p.name)} ${p.org ? quoted(p.org) : p.headline?.slice(0, 60) ?? ""}`.trim()
      : `${quoted(p.name)} ${p.org ? quoted(p.org) : ""} podcast OR panel OR "co-founder" OR team`.replace(/\s+/g, " ");
    return { mission, personKey: p.personKey, name: p.name, firstUrl: own ?? searchUrl(q) };
  });
}

/** The reader's page, cleaned: search-result redirects unwrapped, refused links out, numbered. */
export function toObservation(raw: RawObservation): Observation {
  const seen = new Set<string>();
  const links: Link[] = [];
  for (const l of raw.links) {
    const href = unwrapSearchLink(l.href);
    const text = l.text.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!text || seen.has(href) || refusedLink(text, href)) continue;
    seen.add(href);
    links.push({ i: links.length, text, href });
    if (links.length >= LINKS_MAX) break;
  }
  return { url: raw.url, title: raw.title.slice(0, 500), text: raw.text.slice(0, TEXT_MAX), links };
}

// ---- The model's action, as the extension will carry it out ----

export type ServerAction =
  | { action: "open_link"; index: number; say?: string | null }
  | { action: "search"; query: string; say?: string | null }
  | { action: "scroll"; say?: string | null }
  | { action: "back"; say?: string | null }
  | { action: "record"; findings: unknown[]; say?: string | null }
  | { action: "done"; reason: string; say?: string | null };

export type Step =
  | { kind: "navigate"; url: string; line: string; search?: string }
  | { kind: "scroll"; line: string }
  | { kind: "back"; line: string }
  | { kind: "record" }
  | { kind: "done"; line: string }
  | { kind: "refused"; line: string };

const hostPath = (u: string) => {
  try { const x = new URL(u); const p = x.pathname.replace(/\/$/, ""); return `${x.hostname.replace(/^www\./, "")}${p.length > 40 ? `${p.slice(0, 40)}…` : p}`; } catch { return u; }
};
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/**
 * What the extension does with the model's reply: whatever it says, the agent only opens a link
 * that is on the page, a web link, not an action (refusedLink) and not on a blocked site; a search
 * only goes to the read-only search page. Anything else is refused with a reason.
 */
export function parseAction(a: unknown, obs: Observation, allow: SiteAllow): Step {
  const x = (a ?? {}) as Partial<ServerAction> & Record<string, unknown>;
  switch (x.action) {
    case "open_link": {
      const link = typeof x.index === "number" ? obs.links.find(l => l.i === x.index) : undefined;
      if (!link) return { kind: "refused", line: `Refused: link [${String(x.index)}] isn't on this page` };
      const why = refusedLink(link.text, link.href) ?? siteBlock(link.href, allow);
      if (why) return { kind: "refused", line: `Refused to open "${link.text.slice(0, 40)}": ${why}` };
      return { kind: "navigate", url: link.href, line: `Opening ${hostPath(link.href)}` };
    }
    case "search": {
      const q = typeof x.query === "string" ? x.query.replace(/\s+/g, " ").trim().slice(0, 200) : "";
      if (q.length < 2) return { kind: "refused", line: "Refused: an empty search" };
      return { kind: "navigate", url: searchUrl(q), line: `Searching '${q}'`, search: q };
    }
    case "scroll": return { kind: "scroll", line: `Reading further down ${hostOf(obs.url)}` };
    case "back": return { kind: "back", line: "Going back" };
    case "record": return { kind: "record" };
    case "done": return { kind: "done", line: `Done: ${typeof x.reason === "string" && x.reason.trim() ? x.reason.trim().slice(0, 160) : "nothing more to try"}` };
    default: return { kind: "refused", line: `Refused: "${String(x.action).slice(0, 20)}" isn't an action Smart Scout takes` };
  }
}

// ---- Stopping ----

const SEARCH_BLOCK = /\b(bots use duckduckgo too|anomaly-modal|select all squares containing a duck)\b/i;

/** A login wall, captcha or rate limit (browser Scout's detector), or the search engine's bot check. */
export function wallOf(obs: Pick<Observation, "url" | "title" | "text">): Wall | null {
  if (isSearchPage(obs.url) && SEARCH_BLOCK.test(obs.text.slice(0, 3_000))) return { kind: "captcha", why: "the search engine's bot check" };
  return detectWall(obs);
}

/** The wait before the next page: 3–6 s, randomised. */
export const nextGap = (rand: number = Math.random()) => Math.round(MIN_GAP_MS + Math.min(Math.max(rand, 0), 1) * (MAX_GAP_MS - MIN_GAP_MS));

// ---- What the server kept ----

export interface Kept {
  kind: "role" | "post" | "lead" | "connection"; name: string; otherName?: string; org?: string; title?: string;
  quote: string; url: string; personKey: string; status: "saved" | "updated" | "already_known" | "already_saved";
}
export interface Dropped { kind: string; name: string; why: string }

/** The transcript line for a verified finding. */
export function keptLine(k: Kept): string {
  const role = k.title && k.org ? `${k.title} at ${k.org}` : k.title || k.org;
  const what = k.kind === "connection" ? `${k.name}, publicly connected to ${k.otherName ?? "your person"}`
    : k.kind === "post" ? `a recent post by ${k.name}`
    : role ? `${k.name}, ${role}` : k.name;
  const tail = k.status === "already_known" ? " (verified; already in your network)" : k.status === "already_saved" ? " (verified; already saved)" : " (verified)";
  return `Recorded: ${what}${tail}`;
}
