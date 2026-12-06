// Hooks: recent, specific things a target said or did (dev/docs/05-pipeline.md § Step 7 → Hooks,
// #16). 2 searches, up to 3 pages, one fast-model call, and the same quote check as edges: a hook
// is kept only if its quote is on the page it cites. At most 3 per target, in snap.hooks[dId].
// Prefetched during phase 1 (lib/steps/hooks-prefetch.ts); phase 2 reuses them or gathers now.
import { fetchPage } from "./fetchPage";
import { llm } from "./llm";
import { hooksPrompt } from "./prompts/hooks";
import type { RunHandle } from "./registry";
import { canonicalUrl, search, type SearchResult } from "./search";
import { soft } from "./steps/shared";
import type { Hook, Page, Person, RunSnapshot } from "./types";
import { pageNamesOrg, verifyQuote } from "./verify";
import { hooksObjective } from "./objectives";

export const HOOK_PAGES = 3;
const MAX_HOOKS = 3;
const TOP_N = 4;
const PAGE_CHARS = 4_000;

export function hookQueries(d: Pick<Person, "name" | "org">, year = new Date().getFullYear()): string[] {
  // The org is in the name query and every hook page must name it (D30): hooks become talking
  // points and the earn-a-link plan, so a namesake's podcast must never become one.
  const who = d.org ? `"${d.name}" "${d.org}"` : `"${d.name}"`;
  const out = [`${who} interview OR talk OR post OR announcement ${year}`];
  if (d.org) out.push(`"${d.org}" news OR launch OR announcement`);
  return out;
}

export type GatherOpts = {
  take?: () => boolean;        // reserves one page of a cap (the orbit's hooks:<dId>); false = stop
  onPage?: () => void;         // a page was read (the honesty counter)
};

/** Searches, reads and extracts hooks for one target. null when the model call failed (never stored). */
export async function gatherHooks(h: RunHandle, dId: string, signal?: AbortSignal, o: GatherOpts = {}): Promise<Hook[] | null> {
  const d = h.snap.people[dId];
  if (!d) return [];
  const lists = await Promise.all(hookQueries(d).map(q => soft(() => search(q, TOP_N, signal, h, hooksObjective(d)), [] as SearchResult[])));
  const seen = new Set<string>();
  const picks: SearchResult[] = [];
  for (const r of lists.flat()) {
    const url = canonicalUrl(r.url);
    if (seen.has(url)) continue;
    seen.add(url);
    if (picks.length >= HOOK_PAGES || (o.take && !o.take())) break;
    picks.push(r);
  }
  const read = await Promise.all(picks.map(r => soft(
    () => fetchPage(r.url, r.snippet, { signal, focal: [d.name, ...d.aliases], publishedDate: r.publishedDate, title: r.title, h }),
    null,
  )));
  const pages = read.filter((p): p is Page => !!p && (!d.org || pageNamesOrg(p, d.org)));
  pages.forEach(() => o.onPage?.());
  if (!pages.length || signal?.aborted) return signal?.aborted ? null : [];

  const out = await llm({
    tier: "fast", tag: "hooks", signal, schema: hooksPrompt.schema,
    prompt: hooksPrompt.build({
      name: d.name, headline: d.headline, org: d.org,
      pages: pages.map(p => ({ url: p.url, date: p.date, text: p.text.slice(0, PAGE_CHARS) })),
    }),
  }, h);
  if (!out) return null;
  return checkHooks(out.hooks, pages);
}

/** Keeps hooks whose url is a page we read and whose quote is on that page (max 3). */
export function checkHooks(raw: { hook: string; quote: string; url: string; date?: string | null }[], pages: Page[]): Hook[] {
  const byUrl = new Map(pages.map(p => [canonicalUrl(p.url), p]));
  const out: Hook[] = [];
  for (const x of raw) {
    const page = byUrl.get(canonicalUrl(x.url));
    const hook = x.hook.trim();
    if (!page || !hook || !verifyQuote(x.quote, page.text).ok) continue;
    if (out.some(o => o.url === page.url && o.hook === hook)) continue;
    const date = x.date && !Number.isNaN(new Date(x.date).getTime()) ? x.date : page.date;
    out.push({ hook, url: page.url, date });
    if (out.length === MAX_HOOKS) break;
  }
  return out;
}

// One gather per (run, target) at a time: the prefetch, the messages step and the fallback share it.
const inflight = new WeakMap<RunHandle, Map<string, Promise<Hook[]>>>();

/** snap.hooks[dId] if already gathered (even if empty), else gathers now and stores the result. */
export function hooksFor(h: RunHandle, dId: string, signal?: AbortSignal, o: GatherOpts = {}): Promise<Hook[]> {
  const have = h.snap.hooks[dId];
  if (have) return Promise.resolve(have);
  let runs = inflight.get(h);
  if (!runs) { runs = new Map(); inflight.set(h, runs); }
  const running = runs.get(dId);
  if (running) return running;
  const p = gatherHooks(h, dId, signal, o)
    .then(hooks => {
      if (hooks) h.snap.hooks[dId] = hooks;
      return hooks ?? [];
    })
    .finally(() => runs!.delete(dId));
  runs.set(dId, p);
  return p;
}

// ---- Event dates in hook text (live run, Dec 5: a plan said to attend a seminar held two months
// earlier). Pure: explicit dates only (Month D, YYYY · D Month YYYY · YYYY-MM-DD), never relative ones.

export type DateLabel = "past" | "upcoming" | "undated";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const DATE_RES: [RegExp, (m: RegExpExecArray) => [string, string, string]][] = [
  [new RegExp(`\\b${MON}\\s+${DAY},?\\s+(\\d{4})\\b`, "gi"), m => [m[3], m[1], m[2]]],
  [new RegExp(`\\b${DAY}\\s+${MON},?\\s+(\\d{4})\\b`, "gi"), m => [m[3], m[2], m[1]]],
  [/\b(\d{4})-(\d{2})-(\d{2})\b/g, m => [m[1], m[2], m[3]]],
];

function iso(y: string, mo: string, d: string): string | undefined {
  const month = /^\d+$/.test(mo) ? Number(mo) : MONTHS.indexOf(mo.slice(0, 3).toLowerCase()) + 1;
  const day = Number(d), year = Number(y);
  const t = new Date(Date.UTC(year, month - 1, day));
  if (!month || t.getUTCMonth() !== month - 1 || t.getUTCDate() !== day) return undefined;
  return t.toISOString().slice(0, 10);
}

/** Explicit calendar dates in `text`, as sorted unique YYYY-MM-DD. */
export function parseDates(text: string): string[] {
  const out = new Set<string>();
  for (const [re, parts] of DATE_RES) {
    for (const m of text.matchAll(re)) {
      const d = iso(...parts(m as RegExpExecArray));
      if (d) out.add(d);
    }
  }
  return [...out].sort();
}

/** past = every date in the text is before `today`; upcoming = one is today or later; undated = none. */
export function dateLabel(text: string, today: string): { label: DateLabel; date?: string } {
  const dates = parseDates(text);
  if (!dates.length) return { label: "undated" };
  const day = today.slice(0, 10);
  const next = dates.find(d => d >= day);
  return next ? { label: "upcoming", date: next } : { label: "past", date: dates.at(-1)! };
}

/**
 * Places A shares with this person (D39), as hooks the talking points can cite: "You and Maya
 * Lee both took part in Creator Week 2025". The link is their page, whose quote was checked.
 * Derived from snap.places on every read, so snap.hooks (the gathered hooks) is never changed.
 */
export function placeHooks(snap: Pick<RunSnapshot, "places" | "people">, pid: string): Hook[] {
  const name = snap.people[pid]?.name;
  if (!name) return [];
  return (snap.places?.shared ?? [])
    .filter(s => s.personId === pid)
    .map(s => ({ hook: `You and ${name} both took part in ${s.place.name} (${s.place.type})`, url: s.urls.at(-1)!, date: "unknown" as const }));
}

/** What the talking points read for a target: the gathered hooks, then the places A shares with them. */
export function hooksWithPlaces(snap: Pick<RunSnapshot, "hooks" | "places" | "people">, dId: string): Hook[] {
  return [...(snap.hooks[dId] ?? []), ...placeHooks(snap, dId)];
}

// ---- Hook age (round-three live run: "Comment on his March 2020 #OpenForBusiness post" and a
// 2021 "joined TULA" post were planned as this week's actions). Pure.

export type HookAge = "past" | "upcoming" | "undated" | "old";
export const OLD_MONTHS = 18;

/** The day OLD_MONTHS before `today` (YYYY-MM-DD): a hook dated before it is old. */
export function oldCutoff(today: string): string {
  const t = new Date(`${today.slice(0, 10)}T00:00:00Z`);
  t.setUTCMonth(t.getUTCMonth() - OLD_MONTHS);
  return t.toISOString().slice(0, 10);
}

/**
 * past / upcoming / undated as dateLabel, plus old: dated more than 18 months before today. An
 * explicit date in the text wins; else a year written in the text ("his March 2020 post") that is
 * two or more years back makes it old; else the hook's own date (YYYY-MM-DD) when it has one.
 * Old hooks may be told as history, never as the thing to act on this week.
 */
export function hookAge(text: string, date: string | undefined, today: string): { label: HookAge; date?: string } {
  const day = today.slice(0, 10);
  const cut = oldCutoff(day);
  const own = dateLabel(text, day);
  if (own.label === "upcoming") return own;
  if (own.label === "past") return own.date! < cut ? { label: "old", date: own.date } : own;
  const years = [...text.matchAll(/\b(19\d\d|20\d\d)\b/g)].map(m => Number(m[1]));
  if (years.length && Math.max(...years) <= Number(day.slice(0, 4)) - 2) return { label: "old", date: String(Math.max(...years)) };
  const iso = date && /^\d{4}-\d\d-\d\d/.test(date) ? date.slice(0, 10) : undefined;
  if (!iso) {
    // "2021" or "2021-09": old only if the whole period is before the cutoff.
    const m = date?.match(/^(\d{4})(?:-(\d\d))?$/);
    const end = m ? `${m[1]}-${m[2] ?? "12"}-28` : undefined;
    return end && end < cut ? { label: "old", date: date! } : { label: "undated" };
  }
  if (iso >= day) return { label: "upcoming", date: iso };
  return iso < cut ? { label: "old", date: iso } : { label: "past", date: iso };
}
