// A-side suggestions, "We think you know them" (dev/docs/05-pipeline.md § A-side suggestions,
// #14, D19). Cheap research on A's own public footprint, run inside the orbit queue at priority
// 90: A's links plus 2-3 searches, at most 8 pages, extracted with the orbit prompt (focal = A,
// no org ring). A checked A-person edge goes into snap.aLinked; when that person is also in a
// target's orbit, extract.ts emits person.suggested. It only suggests: a path needs a tap.
import { fetchPage, retryViaJina } from "../fetchPage";
import { isLinkInBio } from "../handles";
import { normHandle, normName, normOrg } from "../people";
import { registerOrbitWork, type OrbitQueue } from "../queue";
import { canonicalUrl, search } from "../search";
import type { Page, RunSnapshot } from "../types";
import { escapeRe, norm, pageNamesOrg } from "../verify";
import { aboutFocal, focalOf, headlineOrgs, orbitState, processResult, type OrbitState } from "./extract";
import { soft } from "./shared";
import type { StepCtx } from "./types";
import { asideObjective } from "../objectives";

export const ASIDE_PRIORITY = 90;
const TOP_N = 4;
const MAX_LINKS = 3;

/**
 * The A-side queries: collabs and interviews by name, each anchored to A's org (else 1-2
 * distinctive words from A's about line), and the best handle for creators. The bare name found
 * namesakes in live runs (Dec 5): "Marcus Chen", a SaaS founder, got a cardiologist's co-speaker.
 * With nothing to anchor on, the name searches are skipped rather than run bare.
 */
export function asideQueries(snap: RunSnapshot): string[] {
  const a = snap.people.a;
  const out: string[] = [];
  const anchor = a ? asideAnchor(snap) : "";
  // A one-word name finds strangers, not A.
  if (a && anchor && normName(a.name).split(" ").length >= 2) {
    out.push(`"${a.name}" collab OR collaboration OR "worked with" OR featuring ${anchor}`, `"${a.name}" podcast OR interview ${anchor}`);
  }
  const handle = a?.handles[0]?.replace(/^@/, "");
  if (snap.normalized?.isCreator && handle) out.push(`"${handle}"`);
  return out;
}

const MAX_ABOUT_WORDS = 2;
// Words that say nothing about which person of that name this is.
const STOP = new Set(("the and for with from that this who what our your their about into over just also very " +
  "i'm im am are was were been being have has had will would can could i me my we us you they them she her he him his its " +
  "work works working worked love loves based help helps helping make makes making people things stuff currently").split(" "));

/** A's org, quoted, else up to two distinctive words from the about line; "" when there are none. */
export function asideAnchor(snap: RunSnapshot): string {
  const org = (snap.normalized?.orgs[0] ?? snap.people.a?.org ?? "").trim();
  if (org) return `"${org.replace(/"/g, "")}"`;
  return asideAboutWords(snap).join(" ");
}

/** Up to two distinctive words from A's about line, capitalised words first; [] when there are none. */
export function asideAboutWords(snap: RunSnapshot): string[] {
  const about = snap.profile.about?.trim() || snap.normalized?.aboutA.trim() || "";
  const nameWords = new Set(normName(snap.profile.name).split(" "));
  const words = [...new Set(about.split(/[^\p{L}\p{N}'&+.-]+/u).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")))]
    .filter(w => w.length >= 3 && /\p{L}/u.test(w) && !/\d/.test(w) && !STOP.has(w.toLowerCase()) && !nameWords.has(w.toLowerCase()));
  // Capitalised words (YouTube, SaaS, Toronto) first: they're the most distinctive.
  const caps = words.filter(w => /\p{Lu}/u.test(w));
  return [...caps, ...words.filter(w => !caps.includes(w))].slice(0, MAX_ABOUT_WORDS);
}

/** A's orgs: the profile's, A's own, and the employers A's headline names. */
export function aOrgs(snap: RunSnapshot): string[] {
  const a = snap.people.a;
  return [...new Set([...(snap.normalized?.orgs ?? []), a?.org, ...headlineOrgs(a?.headline)].map(o => o?.trim()).filter((o): o is string => !!o))];
}

/**
 * D30 for A (D35 follow-up): the quote check proves a sentence names "Marcus Chen", not that it's
 * *our* Marcus Chen. Live (Dec 6): a SaaS founder was linked to a cardiologist via a page naming
 * "Dr. Marcus Chen" in full. A search page counts as about A only if it is one of A's own links
 * (or a link on A's link-in-bio page, as step 1 counts them), names one of A's handles, or names
 * one of A's orgs. With no org, it must name every anchor word the search used (1-2 about-line
 * words): one alone ("Toronto") would still admit the cardiologist. With no org and no anchor
 * the name searches never run, so only A's own links and handle results can pass.
 */
export function pageAboutA(snap: RunSnapshot, page: Pick<Page, "url" | "title" | "text">, url: string, own: Set<string>): boolean {
  if (own.has(url) || own.has(canonicalUrl(page.url))) return true;
  const a = snap.people.a;
  const handles = [...(a?.handles ?? []), ...(snap.normalized?.handles ?? [])].filter(h => normHandle(h).length >= 3);
  if (handles.length && aboutFocal({ handles }, page)) return true;
  const orgs = aOrgs(snap);
  if (orgs.length) return orgs.some(o => pageNamesOrg(page, o) || (!!normOrg(o) && aboutFocal({ org: o, handles: [] }, page)));
  const words = asideAboutWords(snap).map(w => norm(w));
  const hay = norm(`${page.url} ${page.title} ${page.text}`);
  return words.length > 0 && words.every(w => new RegExp(`(^|[^a-z0-9])${escapeRe(w)}([^a-z0-9]|$)`).test(hay));
}

// A's links and the links on A's link-in-bio pages (step 1's "own" set), from the pages already read.
async function ownUrls(st: OrbitState, links: string[]): Promise<Set<string>> {
  const pages = await Promise.all(links.map(u => st.pages.get(canonicalUrl(u)) ?? null));
  const linked = pages.flatMap((p, i) => (p && isLinkInBio(links[i]) ? p.links : []));
  return new Set([...links, ...linked].map(canonicalUrl));
}

/**
 * One of A's own links, read (usually a cache hit from step 1) and, when that read failed, tried
 * once more through Jina alone (D58), so processResult finds the page in the cache. Never for a
 * snippet-only domain such as linkedin.com (rule 6): retryViaJina refuses those.
 */
export async function ownPageOrJina(ctx: StepCtx, url: string): Promise<void> {
  const focal = [ctx.snap.people.a?.name ?? ctx.snap.profile.name];
  const got = await soft(() => fetchPage(url, undefined, { signal: ctx.signal, focal, h: ctx.run }), null);
  if (got || ctx.signal.aborted) return;
  await soft(() => retryViaJina(url, { signal: ctx.signal, focal, h: ctx.run }), null);
}

export function asideWork(q: OrbitQueue, ctx: StepCtx) {
  const st = orbitState(ctx);
  const a = ctx.snap.people.a;
  if (!st || !a) return;
  const focal = () => focalOf(ctx.snap.people.a);
  const links = ctx.snap.profile.links.slice(0, MAX_LINKS);
  const about = async (p: Page, url: string) => pageAboutA(ctx.snap, p, url, await ownUrls(st, links));
  const page = (r: { url: string; snippet?: string; title?: string; publishedDate?: string }, via: string, own = false) => ({
    priority: ASIDE_PRIORITY, kind: "aside" as const,
    run: async () => {
      if (own) await ownPageOrJina(ctx, r.url);
      await processResult(ctx, st, focal(), r, { capKey: "aside", allowOrgRing: false, foundVia: [via], ...(own ? {} : { about }) });
    },
  });

  // A's own links were read (and cached) in step 1, so these cost one extraction each.
  links.forEach((url, i) => q.push(page({ url }, `A:link${i + 1}`, true)));
  asideQueries(ctx.snap).forEach((query, i) => q.push({
    priority: ASIDE_PRIORITY, kind: "aside",
    run: async () => {
      if (q.pagesLeft("aside") <= 0) return;
      const results = await soft(() => search(query, TOP_N, ctx.signal, ctx.run, asideObjective(ctx.snap.people.a ?? a)), []);
      for (const r of results) q.push(page(r, `A:q${i + 1}`));
    },
  }));
}

registerOrbitWork(asideWork);
