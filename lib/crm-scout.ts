// Scout, server side, open web only (dev/docs/08-personal-crm.md § 5, D51). For each saved person,
// most stale first: 1-2 searches through search(), at most 2 pages through fetchPage() (which never
// requests linkedin.com, rule 6, and refuses internal URLs), then the existing hooks prompt. Every
// stored quote passes verifyQuote on the page it cites (rule 1); a hook whose quote isn't on its
// page stores nothing. A person is skipped cleanly on any failure. Nudges: job_change from the
// person's own words (departureIn, D47) or their own profile title naming a new org; new_post
// for a checked hook dated in the last 30 days.
import { putCrmRows, addEvidence, addNudge, listCrmRows, type CrmRow, type EvidenceRow, type EvidenceVia } from "./db";
import type { CrmNudge } from "./crm";
import { fetchPage } from "./fetchPage";
import { anySignal, timeoutSignal } from "./http";
import { ownProfile } from "./boosters";
import { linkedInEvidenceText } from "./linkedin";
import { llm } from "./llm";
import { identityKeys, MAX_KNOWN } from "./memory";
import { normName, profileKey as profileUrlKey, sameOrg } from "./people";
import { hooksPrompt } from "./prompts/hooks";
import { departureIn } from "./prompts/refit";
import { canonicalUrl, isSnippetOnly, search, type SearchResult } from "./search";
import { soft } from "./steps/shared";
import type { Page } from "./types";
import { findName, pageNamesOrg, verifyQuote } from "./verify";

export const SCOUT_BUDGET_MS = 60_000;
export const SCOUT_DEFAULT_LIMIT = 10;
export const SCOUT_PAGES = 2;
export const NEW_POST_DAYS = 30;
const SCOUT_WORKERS = 3;
const RESULTS = 5;
const PAGE_CHARS = 4_000;

export type ScoutEvent =
  | { type: "scout.page"; personKey: string; url: string }
  | { type: "scout.update"; personKey: string; changes: string[] }
  | { type: "scout.nudge"; personKey: string; nudge: CrmNudge }
  | { type: "scout.done"; updated: number; nudges: number };

export type ScoutOpts = { limit?: number; signal?: AbortSignal; emit?: (e: ScoutEvent) => void; now?: number };

/** Scouts the owner's most stale people (lastSeen oldest first, `limit`), within SCOUT_BUDGET_MS. Ends with scout.done. */
export async function scout(ownerKey: string, o: ScoutOpts = {}): Promise<{ updated: number; nudges: number }> {
  const emit = o.emit ?? (() => {});
  const signal = anySignal(o.signal, timeoutSignal(SCOUT_BUDGET_MS));
  const queue = listCrmRows(ownerKey)
    .filter(r => !r.suggested)   // Smart Scout's unconfirmed finds (D53) wait for her Save
    .sort((a, b) => a.lastSeen - b.lastSeen || a.personKey.localeCompare(b.personKey))
    .slice(0, o.limit ?? SCOUT_DEFAULT_LIMIT);
  const total = { updated: 0, nudges: 0 };
  const worker = async () => {
    for (let row = queue.shift(); row && !signal.aborted; row = queue.shift()) {
      const r = await soft(() => scoutPerson(row!, signal, emit, o.now ?? Date.now()), null);
      if (!r) continue;
      if (r.changed) total.updated++;
      total.nudges += r.nudges;
    }
  };
  await Promise.all(Array.from({ length: SCOUT_WORKERS }, worker));
  emit({ type: "scout.done", ...total });
  return total;
}

/** The searches for one person: name and org, plus their own site or handle when they have one. */
export function scoutQueries(r: Pick<CrmRow, "name" | "org" | "headline" | "urls" | "handles">): string[] {
  const out = [r.org ? `"${r.name}" "${r.org}"` : r.headline ? `"${r.name}" ${r.headline.slice(0, 60)}` : `"${r.name}"`];
  const site = (r.urls ?? []).map(hostPath).find(h => h && ownSite(r.name, h) && !profileUrlKey(`https://${h}`) && !isSnippetOnly(`https://${h}`));
  if (site) out.push(`"${r.name}" site:${site.split("/")[0]}`);
  else if (r.handles?.length) out.push(`"${r.name}" "${r.handles[0].replace(/^@/, "")}"`);
  return out;
}

// A saved url is their own site when its host carries their surname ("coleatkinson.dev"); a
// podcast page she saved them from is not, and searching that whole site would find its host.
const compact = (s: string) => s.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const ownSite = (name: string, hp: string) => {
  const last = compact(normName(name).split(" ").at(-1) ?? "");
  return last.length >= 4 && compact(hp.split("/")[0]).includes(last);
};
const hostPath = (u: string) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/+$/, "")}`; } catch { return ""; } };

type Read = { r: SearchResult; page: Page };

async function scoutPerson(row: CrmRow, signal: AbortSignal, emit: (e: ScoutEvent) => void, now: number): Promise<{ changed: boolean; nudges: number }> {
  const lists = [];
  for (const q of scoutQueries(row)) lists.push(await soft(() => search(q, RESULTS, signal, undefined, `Current role, organisation and recent posts of ${row.name}`), [] as SearchResult[]));
  const keys = identityKeys(row);
  const seen = new Set<string>();
  const reads: Read[] = [];
  for (const r of lists.flat()) {
    const url = canonicalUrl(r.url);
    if (seen.has(url) || reads.length >= SCOUT_PAGES || signal.aborted) continue;
    seen.add(url);
    const page = await soft(() => fetchPage(r.url, r.snippet, { signal, focal: [row.name], publishedDate: r.publishedDate, title: r.title }), null);
    if (!page) continue;
    const own = keys.has(profileUrlKey(page.url) ?? "") || (row.urls ?? []).some(u => canonicalUrl(u) === url);
    if (!isAbout(row, page, own)) continue;
    reads.push({ r, page });
    emit({ type: "scout.page", personKey: row.personKey, url: page.url });
  }
  if (!reads.length || signal.aborted) return { changed: false, nudges: 0 };
  const r = await learnFromPages(row, reads.map(x => x.page), lists.flat(), { signal, emit, now });
  return { changed: r.changed, nudges: r.nudges.length };
}

export type Learned = { changed: boolean; changes: string[]; nudges: CrmNudge[] };

/**
 * The per-page step, shared by server Scout (pages it searched and fetched) and browser Scout
 * (`ingestPage`: text the user's own browser read). From pages already accepted as about this
 * person: their own LinkedIn profile among `profileResults` (title + snippet) gives the current
 * org and headline; the hooks prompt gives recent posts. Every stored quote passes verifyQuote on
 * the text of the page it cites (rule 1). Writes the row, receipts and nudges; emits scout.update
 * and scout.nudge. `changes` are what changed, for a log line; `nudges` only the new ones.
 */
export async function learnFromPages(
  row: CrmRow, pages: Page[], profileResults: Pick<SearchResult, "url" | "title" | "snippet">[],
  o: { signal: AbortSignal; emit?: (e: ScoutEvent) => void; now: number; pageChars?: number; via?: EvidenceVia },
): Promise<Learned> {
  const { signal, now } = o;
  const emit = o.emit ?? (() => {});
  const keys = identityKeys(row);
  const evidence: EvidenceRow[] = [];
  const nudges: CrmNudge[] = [];
  const changes: string[] = [];
  const next: CrmRow = { ...row };
  const ev = (url: string, quote: string) => evidence.push({ ownerKey: row.ownerKey, personKey: row.personKey, url, quote, via: o.via ?? "scout", at: now });

  // Their own LinkedIn profile among the results (title and snippet only, never requested): the
  // current org and headline, through the same reader as the known-name check (D49, ownProfile).
  const results = profileResults;
  const prof = ownProfile(row.name, results).profile;
  const res = prof && results.find(r => canonicalUrl(r.url) === canonicalUrl(prof.url));
  if (prof && res) {
    const text = linkedInEvidenceText(res.title, res.snippet ?? "");
    const theirs = keys.has(profileUrlKey(res.url) ?? "") || (!!row.org && pageNamesOrg({ text, title: res.title, url: res.url }, row.org));
    const stillThere = !!row.org && prof.orgs.some(o => sameOrg(o, row.org));
    if (theirs && verifyQuote(prof.quote, text).ok) {
      if (prof.org && !stillThere) {
        if (row.org) nudges.push({ kind: "job_change", text: `${row.name} may have moved from ${row.org} to ${prof.org}`, url: res.url, at: now });
        changes.push(row.org ? `org: ${row.org} → ${prof.org}` : `org: ${prof.org}`);
        next.org = prof.org;
        ev(res.url, prof.quote);
      }
      const headline = prof.headline && (prof.org && !stillThere && !prof.headline.includes(prof.org) ? `${prof.headline} at ${prof.org}` : prof.headline);
      if (headline && headline !== next.headline && !stillThere) {
        changes.push(`headline: ${headline}`);
        next.headline = headline;
        ev(res.url, prof.quote);
      }
    }
  }

  // Hooks: the existing prompt; only quotes found on the page they cite are kept.
  const out = pages.length ? await llm({
    tier: "fast", tag: "scout", signal, schema: hooksPrompt.schema,
    prompt: hooksPrompt.build({
      name: row.name, headline: row.headline, org: row.org,
      pages: pages.map(page => ({ url: page.url, date: page.date, text: page.text.slice(0, o.pageChars ?? PAGE_CHARS) })),
    }),
  }) : null;
  const byUrl = new Map(pages.map(p => [canonicalUrl(p.url), p]));
  const today = new Date(now).toISOString().slice(0, 10);
  let departed = nudges.some(n => n.kind === "job_change");
  for (const h of out?.hooks ?? []) {
    const page = byUrl.get(canonicalUrl(h.url));
    if (!page || !h.hook.trim() || !verifyQuote(h.quote, page.text).ok) continue;
    ev(page.url, h.quote.trim());
    const left = h.kind !== "comment" && row.org ? departureIn(row.org, [{ text: h.quote, url: page.url }]) : null;
    if (left && !departed) {
      departed = true;
      nudges.push({ kind: "job_change", text: `${row.name}: ${left.reason}`, url: page.url, at: now });
    } else if (h.kind !== "comment" && recent(h.date ?? page.date, today)) {
      nudges.push({ kind: "new_post", text: `${row.name}: ${h.hook.trim()}`, url: page.url, at: now });
    }
  }

  const fresh = evidence.length ? addEvidence(evidence) : 0;
  if (changes.length) putCrmRows([next], MAX_KNOWN);
  const said = [...changes, ...(fresh ? [`${fresh} new receipt${fresh === 1 ? "" : "s"}`] : [])];
  if (said.length) emit({ type: "scout.update", personKey: row.personKey, changes: said });
  const added: CrmNudge[] = [];
  for (const nudge of nudges) {
    if (!addNudge({ ownerKey: row.ownerKey, personKey: row.personKey, ...nudge })) continue;
    added.push(nudge);
    emit({ type: "scout.nudge", personKey: row.personKey, nudge });
  }
  return { changed: changes.length > 0 || fresh > 0, changes: said, nudges: added };
}

// ---- Browser Scout (D52): a page the user's own browser read ----

export type IngestPage = { url: string; title: string; text: string; links?: string[]; /** D62: the profile's own photo url */ photo?: string };
export type IngestResult = { updated: boolean; changes: string[]; nudges: CrmNudge[]; skipped?: string };
export const INGEST_PAGE_CHARS = 8_000;

/**
 * One page read by browser Scout in the user's own Chrome: the same per-page step as server Scout
 * (`learnFromPages`) on the text the extension sent, never fetched here. The page must name the
 * person and be theirs or name their org (isAbout); quotes are checked against that text. A
 * LinkedIn profile page she allowed Scout on is read like their own profile result (title +
 * the top of its text). Undefined when the person isn't in this owner's CRM.
 */
export async function ingestPage(ownerKey: string, personKey: string, p: IngestPage, o: { signal?: AbortSignal; now?: number } = {}): Promise<IngestResult | undefined> {
  const row = listCrmRows(ownerKey).find(r => r.personKey === personKey);
  if (!row) return undefined;
  const title = p.title.replace(/^\(\d+\+?\)\s*/, "").trim();   // LinkedIn's "(3) " unread count
  const text = p.text.trim();
  let domain = "";
  try { domain = new URL(p.url).hostname.replace(/^www\./, ""); } catch { /* zod checked it */ }
  const page: Page = { url: p.url, title, text, date: "unknown", domain, via: "direct", links: (p.links ?? []).slice(0, 200) };
  const own = identityKeys(row).has(profileUrlKey(p.url) ?? "") || (row.urls ?? []).some(u => canonicalUrl(u) === canonicalUrl(p.url));
  if (!isAbout(row, page, own)) return { updated: false, changes: [], nudges: [], skipped: `This page doesn't read as ${row.name}'s` };
  // Her own browser showed her this LinkedIn profile (D54): its receipts are labelled "linkedin".
  const linkedIn = !!profileUrlKey(p.url)?.includes("linkedin.com/in/");
  // D62: their own LinkedIn profile's photo (a url her browser read; never fetched here).
  if (own && linkedIn && p.photo && p.photo !== row.photoUrl) putCrmRows([{ ...row, photoUrl: p.photo }], MAX_KNOWN);
  const profile = linkedIn ? [{ url: p.url, title, snippet: profileSnippet(row.name, text) }] : [];
  const signal = anySignal(o.signal, timeoutSignal(SCOUT_BUDGET_MS));
  const r = await learnFromPages(row, [page], profile, { signal, now: o.now ?? Date.now(), pageChars: INGEST_PAGE_CHARS, ...(linkedIn ? { via: "linkedin" as const } : {}) });
  return { updated: r.changed, changes: r.changes, nudges: r.nudges };
}

// The top card of a LinkedIn profile as the page shows it, read like a search snippet: the name,
// pronouns, degree badge, "Contact info", follower / connection counts, the mutuals line and the
// action buttons are dropped, so the first line is their headline, never their name.
const PROFILE_NOISE = /^(?:·\s*)?(?:1st|2nd|3rd\+?)$|^[·•]$|^\(?(?:he|she|they|ze|xe)\s*\/\s*\w+\)?$|^contact info$|\b(?:connections?|followers?)$|^(?:message|more|follow|connect|pending|open to|add profile section)$/i;
export function profileSnippet(name: string, text: string): string {
  const me = normName(name);
  return text.split("\n").map(l => l.trim()).filter(l => l && normName(l) !== me && !PROFILE_NOISE.test(l)).join("\n").slice(0, 1_500);
}

// A page is about this person: it names them, and it is one of their own pages or names their org
// (D30's namesake rule). With no org saved, naming them on their own page or by full name is enough.
function isAbout(row: CrmRow, page: Page, own: boolean): boolean {
  if (findName(row.name, [], `${page.title}\n${page.text}`) < 0) return false;
  if (own) return true;
  return row.org ? pageNamesOrg(page, row.org) : normName(row.name).split(" ").length >= 2;
}

/** A YYYY-MM-DD date within NEW_POST_DAYS before `today` (or today). */
export function recent(date: string | undefined, today: string): boolean {
  if (!date || !/^\d{4}-\d\d-\d\d/.test(date)) return false;
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 86_400_000;
  return days >= 0 && days <= NEW_POST_DAYS;
}
