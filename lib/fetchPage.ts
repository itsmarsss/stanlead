// Page reading (dev/docs/05-pipeline.md § Page reading): snippet-only short-circuit (never
// linkedin.com), direct fetch with a 2 MB cap, jsdom + Readability, Jina fallback, snippet
// last resort, clean-up with a focal window, and the cache (failures for 1 hour only).
import { cacheKey, get, put } from "./cache";
import { getEnv } from "./env";
import { anySignal, httpFetch } from "./http";
import { pools } from "./limits";
import type { RunHandle } from "./registry";
import { canonicalUrl, domainOf, hostMatches, hostOf, isSnippetOnly, toIsoDate } from "./search";
import type { Page } from "./types";

export type FetchPageOpts = {
  signal?: AbortSignal;
  focal?: string[];          // names to keep a window around when the page is long
  publishedDate?: string;    // from the search API: first in the date order
  title?: string;            // from the search result, for snippet pages
  h?: RunHandle;             // for debug events
};

const MAX_BYTES = 2 * 1024 * 1024;
const DIRECT_TIMEOUT_MS = 8_000;
const JINA_TIMEOUT_MS = 10_000;
const MIN_TEXT = 300;
const MIN_SNIPPET = 200;
const FAILURE_TTL_MS = 60 * 60 * 1000;
const MAX_REDIRECTS = 5;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

type Parsed = { title: string; text: string; links: string[]; date: string | "unknown" };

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

  const key = cacheKey("page", canon);
  const hit = get<Page | { failed: true }>(key);
  if (hit) {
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
    url, domain, via, title: p.title, links: p.links,
    date: toIsoDate(opts.publishedDate) ?? p.date,
    text: cleanText(p.text, opts.focal),
  });

  if (!jinaFirst) {
    const direct = await fetchDirect(url, opts.signal).catch(rethrowGuard);
    if (direct && direct.text.length >= MIN_TEXT) return make(direct, "direct");
  }
  if (opts.signal?.aborted) return null;
  const jina = await fetchJina(url, opts.signal).catch(rethrowGuard);
  if (jina && jina.text.length >= MIN_TEXT) return make(jina, "jina");
  if (fallbackSnippet && fallbackSnippet.trim().length >= MIN_SNIPPET) return snippetPage(url, domain, fallbackSnippet, opts);
  return null;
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
  const sig = anySignal(signal, AbortSignal.timeout(DIRECT_TIMEOUT_MS));
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // Redirects are followed by hand so a hop to linkedin.com is dropped, never requested.
    if (hop > 0 && isSnippetOnly(current)) return null;
    assertFetchable(current);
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
    const date = extractDate(doc);
    doc.querySelectorAll("script:not([type='application/ld+json']), style, noscript, template").forEach(el => el.remove());
    const bodyText = doc.body?.textContent ?? "";
    const article = new Readability(doc).parse();
    const text = article?.textContent && article.textContent.trim().length >= MIN_TEXT ? article.textContent : bodyText;
    return { title: (article?.title || doc.title || "").trim(), text, links, date };
  } finally {
    dom.window.close();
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
  const key = getEnv().JINA_API_KEY;
  const res = await httpFetch(`https://r.jina.ai/${url}`, {
    headers: { Accept: "text/plain", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    signal: anySignal(signal, AbortSignal.timeout(JINA_TIMEOUT_MS)),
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

// Collapse whitespace, drop short lines repeated 3+ times (menus, footers), cap at 12k
// characters keeping a window around the first mention of a focal name.
export function cleanText(raw: string, focal: string[] = []): string {
  const lines = raw.split(/\r?\n/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const counts = new Map<string, number>();
  for (const l of lines) if (l.length < 25) counts.set(l, (counts.get(l) ?? 0) + 1);
  const text = lines.filter(l => l.length >= 25 || (counts.get(l) ?? 0) < 3).join("\n");
  if (text.length <= MAX_CHARS) return text;

  const lower = text.toLowerCase();
  const hits = focal.map(f => f.trim().toLowerCase()).filter(Boolean).map(f => lower.indexOf(f)).filter(i => i >= 0);
  const at = hits.length ? Math.min(...hits) : -1;
  if (at < 0 || at + WINDOW_CHARS / 2 <= MAX_CHARS) return text.slice(0, MAX_CHARS);
  const start = Math.max(HEAD_CHARS, at - WINDOW_CHARS / 2);
  return text.slice(0, HEAD_CHARS) + "\n…\n" + text.slice(start, start + WINDOW_CHARS);
}
