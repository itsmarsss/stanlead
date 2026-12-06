// Page reading (dev/docs/05-pipeline.md § Page reading): snippet-only short-circuit (never
// linkedin.com), blocked hosts never requested, direct fetch with a 2 MB cap, jsdom + Readability,
// Jina hedged in parallel (D37), a per-page deadline, snippet last resort, clean-up with a focal
// window, and the cache (failures for 1 hour only).
import { cacheKey, get, put } from "./cache";
import { getEnv } from "./env";
import { anySignal, httpFetch, publicUrlBlockReason, timeoutSignal, urlBlockReason } from "./http";
import { pools } from "./limits";
import type { RunHandle } from "./registry";
import { canonicalUrl, domainOf, hostMatches, hostOf, isBlocked, isSnippetOnly, toIsoDate } from "./search";
import type { Page, PageImage } from "./types";

export type FetchPageOpts = {
  signal?: AbortSignal;
  focal?: string[];          // names to keep a window around when the page is long
  publishedDate?: string;    // from the search API: first in the date order
  title?: string;            // from the search result, for snippet pages
  h?: RunHandle;             // for debug events
  // A's own page (step 1 only): also keep Page.ownText, the whole body text with every short line.
  // Readability keeps a store's product grid and drops the bio above it, and a creator's short
  // lines are their writing, not a menu. Page.text is the same as without it.
  keepShort?: boolean;
};

const MAX_BYTES = 2 * 1024 * 1024;
// Timing envelope (D37): direct gets 5 s to its final headers and 8 s in all; Jina joins after
// 3 s (or as soon as direct fails) and the first good body wins; at 10 s the page gives up on
// both and falls back to the snippet. Before D37 the slow path was 8 s direct + 10 s Jina = 18 s.
export const DIRECT_HEADERS_MS = 5_000;
export const DIRECT_TOTAL_MS = 8_000;
export const HEDGE_MS = 3_000;
export const PAGE_DEADLINE_MS = 10_000;
const MIN_TEXT = 300;
const MIN_SNIPPET = 200;
const FAILURE_TTL_MS = 60 * 60 * 1000;
const MAX_REDIRECTS = 5;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

type Parsed = { title: string; text: string; links: string[]; date: string | "unknown"; images?: PageImage[]; bodyText?: string };

export async function fetchPage(url: string, fallbackSnippet?: string, opts: FetchPageOpts = {}): Promise<Page | null> {
  const canon = canonicalUrl(url);
  const domain = domainOf(canon);
  const t0 = Date.now();
  const debug = (tag: string, cache: boolean) =>
    opts.h?.emit({ type: "debug", kind: "page", detail: { tag, cache, ms: Date.now() - t0, url: canon } });

  // LinkedIn and other snippet-only domains are never requested (D17).
  if (isSnippetOnly(canon)) {
    return fallbackSnippet ? snippetPage(canon, domain, fallbackSnippet, opts) : null;
  }

  // Blocked hosts (BLOCK_DOMAINS, data brokers: D31) are never a source, so never worth a request.
  if (isBlocked(canon)) {
    debug("blocked", false);
    return null;
  }

  const key = cacheKey("page", canon);
  const hit = get<Page | { failed: true }>(key);
  // A page cached without ownText is read again for keepShort, and cached again with it.
  const lacksOwn = !!hit && opts.keepShort && !("failed" in hit) && hit.ownText === undefined && hit.via !== "snippet";
  if (hit && !lacksOwn) {
    debug("failed" in hit ? "failed" : hit.via, true);
    return "failed" in hit ? null : hit;
  }

  const page = await pools.page(() => readPage(canon, domain, fallbackSnippet, opts));
  // An abort (step timeout, Find my path) says nothing about the page: don't cache it as failed.
  if (!page && opts.signal?.aborted) return null;
  if (!page) {
    put(key, "page", { failed: true }, FAILURE_TTL_MS);
    debug("failed", false);
    return null;
  }
  // A snippet stand-in is a degraded result: keep it no longer than a failure, so the real page is retried.
  put(key, "page", page, page.via === "snippet" ? FAILURE_TTL_MS : undefined);
  debug(page.via, false);
  return page;
}

async function readPage(url: string, domain: string, fallbackSnippet: string | undefined, opts: FetchPageOpts): Promise<Page | null> {
  if (opts.signal?.aborted) return null;
  const host = hostOf(url);
  const jinaFirst = getEnv().JINA_DOMAINS.some(d => hostMatches(host, d.toLowerCase()));
  const make = (p: Parsed, via: Page["via"]): Page => ({
    url, domain, via, title: p.title, links: p.links, ...(p.images?.length ? { images: p.images } : {}),
    date: toIsoDate(opts.publishedDate) ?? p.date,
    text: cleanText(p.text, opts.focal),
    // Jina's markdown is already the whole page.
    ...(opts.keepShort ? { ownText: cleanText(p.bodyText ?? p.text, opts.focal, true) } : {}),
  });

  const body = await raceBodies(url, jinaFirst, opts.signal);
  if (opts.signal?.aborted) return null;
  if (body) return make(body.parsed, body.via);
  if (fallbackSnippet && fallbackSnippet.trim().length >= MIN_SNIPPET) return snippetPage(url, domain, fallbackSnippet, opts);
  return null;
}

type Body = { parsed: Parsed; via: "direct" | "jina" };

// Direct first; Jina joins after HEDGE_MS, or at once when direct fails or comes back short. The
// first good body wins and the other leg is aborted. At PAGE_DEADLINE_MS, or when the caller's
// signal aborts, both legs are aborted and this resolves null, even if a fetch ignores its signal,
// so one slow host never holds a page slot or the step.
function raceBodies(url: string, jinaFirst: boolean, signal?: AbortSignal): Promise<Body | null> {
  return new Promise((resolve, reject) => {
    const stop = new AbortController();
    const sig = anySignal(signal, stop.signal);
    let pending = 0, jinaStarted = false, settled = false;
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: Body | null, err?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedge);
      clearTimeout(deadline);
      signal?.removeEventListener("abort", onAbort);
      stop.abort(new DOMException("Page read settled.", "AbortError"));
      if (err) reject(err); else resolve(value);
    };
    const onAbort = () => finish(null);
    const leg = (via: Body["via"], run: () => Promise<Parsed | null>) => {
      pending++;
      run().catch(rethrowGuard).then(parsed => {
        pending--;
        if (parsed && parsed.text.length >= MIN_TEXT) return finish({ parsed, via });
        if (via === "direct") startJina();
        if (pending === 0) finish(null);
      }, err => finish(null, err));
    };
    const startJina = () => {
      if (jinaStarted || settled) return;
      jinaStarted = true;
      clearTimeout(hedge);
      leg("jina", () => fetchJina(url, sig));
    };
    const deadline = setTimeout(() => finish(null), PAGE_DEADLINE_MS);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (jinaFirst) { startJina(); return; }
    leg("direct", () => fetchDirect(url, sig));
    hedge = setTimeout(startJina, HEDGE_MS);
  });
}

// A's own links get one more try through Jina alone (D58): live r_cbb7d407ebf7 lost A's site
// after 17.7 s, most of it queued for a page slot, and its failure was then cached for an hour.
// Short, because the orbit is waiting on it; a miss caches nothing new (rule 5).
export const JINA_RETRY_MS = 6_000;

/**
 * Reads `url` through Jina only, with a JINA_RETRY_MS budget. A good body (300+ characters) is
 * cached as the page, replacing a cached failure; anything else returns null and writes nothing.
 * Never for linkedin.com or another snippet-only domain (rule 6), or a blocked host.
 */
export async function retryViaJina(url: string, opts: Pick<FetchPageOpts, "signal" | "focal" | "h"> = {}): Promise<Page | null> {
  const canon = canonicalUrl(url);
  if (isSnippetOnly(canon) || isBlocked(canon) || opts.signal?.aborted) return null;
  const t0 = Date.now();
  const parsed = await pools.page(() => fetchJina(canon, anySignal(opts.signal, timeoutSignal(JINA_RETRY_MS))).catch(rethrowGuard));
  const ok = !!parsed && parsed.text.length >= MIN_TEXT && !opts.signal?.aborted;
  opts.h?.emit({ type: "debug", kind: "page", detail: { tag: ok ? "jina-retry" : "jina-retry:failed", cache: false, ms: Date.now() - t0, url: canon } });
  if (!ok) return null;
  const page: Page = {
    url: canon, domain: domainOf(canon), via: "jina", title: parsed.title, links: parsed.links,
    date: parsed.date, text: cleanText(parsed.text, opts.focal),
  };
  put(cacheKey("page", canon), "page", page);
  return page;
}

function snippetPage(url: string, domain: string, snippet: string, opts: FetchPageOpts): Page {
  return {
    url, domain, via: "snippet", title: opts.title ?? "", links: [],
    date: toIsoDate(opts.publishedDate) ?? "unknown",
    text: cleanText(snippet, opts.focal),
  };
}

// Network errors are just "no page"; the snippet-only guard must surface.
function rethrowGuard(err: unknown): null {
  if ((err as { guard?: boolean })?.guard) throw err;
  return null;
}

// The last line of defence: nothing on a snippet-only domain ever reaches the network.
export function assertFetchable(url: string): void {
  if (isSnippetOnly(url)) {
    throw Object.assign(new Error(`Refusing to request a snippet-only domain: ${hostOf(url)}`), { guard: true });
  }
}

// ---- Direct fetch ----

async function fetchDirect(url: string, signal?: AbortSignal): Promise<Parsed | null> {
  // A host that hasn't sent its final headers in 5 s rarely sends a useful body; once it has,
  // the body may take until the 8 s total.
  const headers = new AbortController();
  const headersTimer = setTimeout(() => headers.abort(new DOMException("No headers in time.", "TimeoutError")), DIRECT_HEADERS_MS);
  try {
    return await readDirect(url, anySignal(signal, timeoutSignal(DIRECT_TOTAL_MS), headers.signal), () => clearTimeout(headersTimer));
  } finally {
    clearTimeout(headersTimer);
  }
}

async function readDirect(url: string, sig: AbortSignal, gotHeaders: () => void): Promise<Parsed | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // Redirects are followed by hand so a hop to linkedin.com or a people-data broker (D31) is
    // dropped, never requested.
    if (hop > 0 && (isSnippetOnly(current) || isBlocked(current))) return null;
    assertFetchable(current);
    // SSRF guard: every hop, the first included, must be a public http(s) host (lib/http.ts).
    if (await publicUrlBlockReason(current)) return null;
    if (sig.aborted) return null;
    const res = await httpFetch(current, {
      headers: { "User-Agent": UA, Accept: "text/html,text/plain;q=0.9,*/*;q=0.5", "Accept-Language": "en-US,en;q=0.9" },
      redirect: "manual", signal: sig,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel();
      if (!loc) return null;
      current = new URL(loc, current).toString();
      continue;
    }
    gotHeaders();
    if (!res.ok) { await res.body?.cancel(); return null; }
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    const isHtml = type.includes("text/html") || type.includes("application/xhtml");
    if (!isHtml && !type.includes("text/plain")) { await res.body?.cancel(); return null; }
    const body = await readCapped(res, MAX_BYTES);
    return isHtml ? parseHtml(body, current) : { title: "", text: body, links: extractUrls(body), date: "unknown" };
  }
  return null;
}

// Reads at most `cap` bytes; never `await res.text()` on a body of unknown size.
export async function readCapped(res: Response, cap: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const room = cap - total;
    chunks.push(value.byteLength > room ? value.subarray(0, room) : value);
    total += Math.min(value.byteLength, room);
    if (total >= cap) { await reader.cancel(); break; }
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  return new TextDecoder().decode(buf);
}

// jsdom + Readability. Links and the date are read from the raw DOM first, because
// Readability mutates the document.
export async function parseHtml(html: string, url: string): Promise<Parsed> {
  const { JSDOM, VirtualConsole } = await import("jsdom");          // slow to load: only when needed
  const { Readability } = await import("@mozilla/readability");
  const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() });
  const doc = dom.window.document;
  try {
    const links = extractLinks(doc);
    const images = extractImages(doc);
    const date = extractDate(doc);
    doc.querySelectorAll("script:not([type='application/ld+json']), style, noscript, template").forEach(el => el.remove());
    separateBlocks(doc);
    const bodyText = doc.body?.textContent ?? "";
    const article = new Readability(doc).parse();
    const text = article?.textContent && article.textContent.trim().length >= MIN_TEXT ? article.textContent : bodyText;
    return { title: (article?.title || doc.title || "").trim(), text, links, date, images, bodyText };
  } finally {
    dom.window.close();
  }
}

// textContent joins sibling elements with nothing between them, so a team card
// (<div>Jamal Haymour</div><div>CRO</div>) read as "Jamal HaymourCRO" and findName never matched
// (live, Veza's /about-us). A line break around every block element keeps names, roles and
// sentences apart; cleanText collapses the empty lines this leaves.
const BLOCKS = "address, article, aside, blockquote, br, dd, div, dl, dt, figcaption, figure, footer, form, h1, h2, h3, h4, h5, h6, header, hr, li, main, nav, ol, p, pre, section, table, tbody, td, tfoot, th, thead, tr, ul";

export function separateBlocks(doc: Document) {
  // Inside the element, not beside it: Readability drops whitespace-only nodes between blocks.
  for (const el of Array.from(doc.body?.querySelectorAll(BLOCKS) ?? [])) {
    if (el.tagName === "BR" || el.tagName === "HR") { el.after(doc.createTextNode("\n")); continue; }
    el.prepend(doc.createTextNode("\n"));
    el.append(doc.createTextNode("\n"));
  }
}

export function extractLinks(doc: Document): string[] {
  const out = new Set<string>();
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const href = (a as HTMLAnchorElement).href;   // absolute, resolved against the page URL
    if (/^https?:\/\//i.test(href)) out.add(href);
    if (out.size >= 200) break;
  }
  return [...out];
}

const MAX_IMAGES = 100;
const MAX_NEARBY = 160;
// Elements that usually hold a name in a team card or figure.
const NAME_LIKE = "h1, h2, h3, h4, h5, h6, figcaption, strong, b, [itemprop='name'], [class*='name']";

/**
 * The first 100 <img>s as { src (absolute), alt, nearbyText } (#27). Hidden and presentational
 * images are skipped. nearbyText is the figcaption, else the name-like text of the smallest
 * container that holds only this image, else that container's text if it is short; "" when the
 * nearest text also covers other images (a group or a gallery), so it can't name this one.
 */
export function extractImages(doc: Document): PageImage[] {
  const out: PageImage[] = [];
  for (const el of Array.from(doc.querySelectorAll("img")).slice(0, MAX_IMAGES)) {
    const img = el as HTMLImageElement;
    if (img.getAttribute("role") === "presentation" || img.getAttribute("aria-hidden") === "true" || isTiny(img)) continue;
    const src = imageSrc(img, doc.baseURI);
    if (!src) continue;
    out.push({ src, alt: squash(img.getAttribute("alt") ?? ""), nearbyText: nearbyText(img, doc) });
  }
  return out;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function isTiny(img: Element): boolean {
  const w = Number(img.getAttribute("width")), h = Number(img.getAttribute("height"));
  return (w > 0 && w < 40) || (h > 0 && h < 40);
}

// Lazy loaders keep the real URL in data-src / srcset and a placeholder in src.
function imageSrc(img: Element, base: string): string | undefined {
  const firstSrcset = (img.getAttribute("srcset") ?? img.getAttribute("data-srcset") ?? "").split(",")[0]?.trim().split(/\s+/)[0];
  for (const raw of [img.getAttribute("src"), img.getAttribute("data-src"), img.getAttribute("data-lazy-src"), firstSrcset]) {
    if (!raw || raw.startsWith("data:")) continue;
    try {
      const u = new URL(raw, base);
      if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
    } catch { /* not a URL */ }
  }
  return undefined;
}

function nearbyText(img: Element, doc: Document): string {
  const fig = img.closest("figure");
  if (fig && fig.querySelectorAll("img").length === 1) {
    const cap = squash(fig.querySelector("figcaption")?.textContent ?? "");
    if (cap) return cap.slice(0, MAX_NEARBY);
  }
  for (let el = img.parentElement, depth = 0; el && el !== doc.body && depth < 4; el = el.parentElement, depth++) {
    if (el.querySelectorAll("img").length > 1) return "";
    const text = squash(el.textContent ?? "");
    if (!text) continue;
    const names = Array.from(el.querySelectorAll(NAME_LIKE)).map(n => squash(n.textContent ?? "")).filter(Boolean);
    if (names.length) return names.join(" · ").slice(0, MAX_NEARBY);
    return text.length <= MAX_NEARBY ? text : "";
  }
  return "";
}

// article:published_time -> JSON-LD datePublished -> <time datetime> -> "unknown" (D9).
// The search API's date, when there is one, is applied by the caller and wins.
export function extractDate(doc: Document): string | "unknown" {
  const meta = doc.querySelector("meta[property='article:published_time']")?.getAttribute("content");
  const fromMeta = toIsoDate(meta);
  if (fromMeta) return fromMeta;
  for (const s of Array.from(doc.querySelectorAll("script[type='application/ld+json']"))) {
    try {
      const found = toIsoDate(findDatePublished(JSON.parse(s.textContent ?? "")));
      if (found) return found;
    } catch { /* malformed JSON-LD is common; skip it */ }
  }
  for (const t of Array.from(doc.querySelectorAll("time[datetime]"))) {
    const found = toIsoDate(t.getAttribute("datetime"));
    if (found) return found;
  }
  return "unknown";
}

function findDatePublished(x: unknown): string | undefined {
  if (Array.isArray(x)) {
    for (const item of x) { const d = findDatePublished(item); if (d) return d; }
    return undefined;
  }
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>;
  if (typeof o.datePublished === "string") return o.datePublished;
  return findDatePublished(o["@graph"]);
}

// ---- Jina ----

async function fetchJina(url: string, signal?: AbortSignal): Promise<Parsed | null> {
  assertFetchable(url);   // Jina would request it on our behalf
  if (urlBlockReason(url)) return null;   // and never hand it an internal URL either
  const key = getEnv().JINA_API_KEY;
  const res = await httpFetch(`https://r.jina.ai/${url}`, {
    headers: { Accept: "text/plain", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    signal,   // bounded by the page deadline (raceBodies)
  });
  if (!res.ok) { await res.body?.cancel(); return null; }
  return parseJina(await readCapped(res, MAX_BYTES));
}

// Jina returns "Title: …\nURL Source: …\nPublished Time: …\nMarkdown Content:\n…".
export function parseJina(body: string): Parsed {
  const header = (name: string) => body.match(new RegExp(`^${name}:\\s*(.+)$`, "mi"))?.[1]?.trim();
  const marker = body.search(/^Markdown Content:\s*$/mi);
  const text = marker >= 0 ? body.slice(marker).replace(/^Markdown Content:\s*/i, "") : body;
  return { title: header("Title") ?? "", text, links: extractUrls(text), date: toIsoDate(header("Published Time")) ?? "unknown" };
}

// Markdown links [text](url) first, then bare URLs; absolute http(s) only, first 200.
function extractUrls(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)) out.add(m[1]);
  for (const m of text.matchAll(/https?:\/\/[^\s<>()"'\]]+/g)) out.add(m[0].replace(/[.,;:]+$/, ""));
  return [...out].slice(0, 200);
}

// ---- Clean-up ----

const MAX_CHARS = 12_000;
const HEAD_CHARS = 8_000;
const WINDOW_CHARS = 4_000;

// Collapse whitespace, drop short lines repeated 3+ times (menus, footers) unless keepShort,
// cap at 12k characters keeping a window around the first mention of a focal name.
export function cleanText(raw: string, focal: string[] = [], keepShort = false): string {
  const lines = raw.split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const counts = new Map<string, number>();
  for (const l of lines) if (l.length < 25) counts.set(l, (counts.get(l) ?? 0) + 1);
  const text = lines.filter(l => keepShort || l.length >= 25 || (counts.get(l) ?? 0) < 3).join("\n");
  if (text.length <= MAX_CHARS) return text;

  const lower = text.toLowerCase();
  const hits = focal.map(f => f.trim().toLowerCase()).filter(Boolean).map(f => lower.indexOf(f)).filter(i => i >= 0);
  const at = hits.length ? Math.min(...hits) : -1;
  if (at < 0 || at + WINDOW_CHARS / 2 <= MAX_CHARS) return text.slice(0, MAX_CHARS);
  const start = Math.max(HEAD_CHARS, at - WINDOW_CHARS / 2);
  return text.slice(0, HEAD_CHARS) + "\n…\n" + text.slice(start, start + WINDOW_CHARS);
}
