// Web search (dev/docs/05-pipeline.md § Web search): Exa, Tavily and Brave adapters, site:
// handling, URL canonicalisation, blocked and snippet-only domains, a sticky fallback
// provider, the cache and the search pool.
import { cacheKey, get, put } from "./cache";
import { getEnv, requireEnv } from "./env";
import { anySignal, httpFetch, sleep, timeoutSignal } from "./http";
import { pools } from "./limits";
import type { RunHandle } from "./registry";

export type SearchResult = {
  url: string; title: string; snippet: string; publishedDate?: string;
  provider: string; snippetOnly: boolean;   // true for SNIPPET_ONLY_DOMAINS (linkedin.com): never fetch
};

export type Provider = "exa" | "tavily" | "brave";

type Site = { domain: string; path: string };
type Raw = { url: string; title: string; snippet: string; publishedDate?: string };

const TIMEOUT_MS = 6_000;
const BACKOFF_MS = [500, 1500];
const SEARCH_ENGINE_HOSTS = ["google.com", "bing.com", "duckduckgo.com", "search.yahoo.com", "search.brave.com", "yandex.com", "baidu.com"];

// Set after the primary provider keeps failing with 402/429/5xx: used for the rest of the process.
let sticky = false;

// `objective` is the goal this search serves (which pages should rank first, what to pull from
// them). Exa uses it to rank; every pipeline call passes one (dev/docs/05-pipeline.md § Web search).
export async function search(q: string, n = 5, signal?: AbortSignal, h?: RunHandle, objective?: string): Promise<SearchResult[]> {
  const env = getEnv();
  const query = q.trim().replace(/\s+/g, " ");
  const fallback = env.SEARCH_FALLBACK && env.SEARCH_FALLBACK !== env.SEARCH_PROVIDER ? env.SEARCH_FALLBACK : undefined;
  if (sticky && fallback) return searchWith(fallback, query, n, signal, h, objective);
  try {
    return await searchWith(env.SEARCH_PROVIDER, query, n, signal, h, objective);
  } catch (err) {
    if (!fallback || !switchesProvider(err) || signal?.aborted) throw err;
    sticky = true;
    h?.emit({ type: "debug", kind: "search", detail: { tag: `fallback:${env.SEARCH_PROVIDER}->${fallback}`, cache: false, query } });
    return searchWith(fallback, query, n, signal, h, objective);
  }
}

async function searchWith(provider: Provider, query: string, n: number, signal?: AbortSignal, h?: RunHandle, objective?: string): Promise<SearchResult[]> {
  // Only Exa reads the objective, so it's part of Exa's cache key only.
  const obj = provider === "exa" && objective ? `:${objective.trim()}` : "";
  const key = cacheKey("search", `${provider}:${query.toLowerCase()}:${n}${obj}`);
  const hit = get<SearchResult[]>(key);
  if (hit) {
    h?.emit({ type: "debug", kind: "search", detail: { tag: provider, cache: true, query } });
    return hit.filter(r => !isBlocked(r.url));   // a domain blocked after the result was cached
  }
  const { q, site } = parseSite(query);
  const t0 = Date.now();
  let raw: Raw[] | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      raw = await pools.search(() => callProvider(provider, provider === "brave" ? query : q, n, site, anySignal(signal, timeoutSignal(TIMEOUT_MS)), objective));
      break;
    } catch (err) {
      if (signal?.aborted || attempt >= BACKOFF_MS.length || !isRetryable(err)) throw err;
      await sleep(BACKOFF_MS[attempt], signal);
    }
  }
  const results = clean(raw, provider, n, site);
  put(key, "search", results);
  h?.emit({ type: "debug", kind: "search", detail: { tag: provider, cache: false, ms: Date.now() - t0, query } });
  return results;
}

function clean(raw: Raw[], provider: Provider, n: number, site?: Site): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const r of raw) {
    const url = canonicalUrl(r.url);
    if (!/^https:\/\//.test(url) || seen.has(url) || isBlocked(url)) continue;
    if (site && !matchesSite(url, site)) continue;
    seen.add(url);
    out.push({
      url, title: r.title.trim(), snippet: r.snippet.trim(),
      ...(toIsoDate(r.publishedDate) ? { publishedDate: toIsoDate(r.publishedDate) } : {}),
      provider, snippetOnly: isSnippetOnly(url),
    });
  }
  return out.slice(0, n);
}

// "site:linkedin.com/in \"Maya Lee\"" -> query without the token + { linkedin.com, /in }.
export function parseSite(query: string): { q: string; site?: Site } {
  const m = query.match(/(?:^|\s)site:(\S+)/i);
  if (!m) return { q: query };
  const raw = m[1].replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const slash = raw.indexOf("/");
  const site = slash < 0 ? { domain: raw.toLowerCase(), path: "" } : { domain: raw.slice(0, slash).toLowerCase(), path: raw.slice(slash) };
  return { q: query.replace(m[0], " ").replace(/\s+/g, " ").trim(), site };
}

function matchesSite(url: string, site: Site): boolean {
  const u = new URL(url);
  if (!hostMatches(u.hostname, site.domain)) return false;
  return !site.path || (u.pathname + "/").startsWith(site.path + "/");
}

// ---- Providers ----

async function callProvider(provider: Provider, q: string, n: number, site: Site | undefined, signal: AbortSignal, objective?: string): Promise<Raw[]> {
  const key = providerKey(provider);
  if (provider === "exa") {
    // Exa's recommended request: query + highlights. numResults (page caps) and includeDomains
    // (only for explicit site: queries, e.g. LinkedIn profiles) are deliberate product choices.
    const json = await postJson("https://api.exa.ai/search", { "x-api-key": key }, {
      query: q, type: "auto", numResults: n,
      ...(objective?.trim() ? { objective: objective.trim().slice(0, 4096) } : {}),
      ...(site ? { includeDomains: [site.domain] } : {}),
      contents: { highlights: true },
    }, signal, provider) as { results?: { url: string; title?: string | null; highlights?: string[]; text?: string; publishedDate?: string | null }[] };
    return (json.results ?? []).map(r => ({
      url: r.url, title: r.title ?? "",
      snippet: r.highlights?.length ? r.highlights.join(" … ") : r.text ?? "",
      publishedDate: r.publishedDate ?? undefined,
    }));
  }
  if (provider === "tavily") {
    const json = await postJson("https://api.tavily.com/search", { Authorization: `Bearer ${key}` }, {
      query: q, max_results: n, search_depth: "basic",
      ...(site ? { include_domains: [site.domain] } : {}),
    }, signal, provider) as { results?: { url: string; title?: string; content?: string; published_date?: string }[] };
    return (json.results ?? []).map(r => ({ url: r.url, title: r.title ?? "", snippet: r.content ?? "", publishedDate: r.published_date }));
  }
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`;
  const res = await httpFetch(url, { headers: { "X-Subscription-Token": key, Accept: "application/json" }, signal });
  if (!res.ok) throw httpError(provider, res.status);
  const json = await res.json() as { web?: { results?: { url: string; title?: string; description?: string; page_age?: string }[] } };
  return (json.web?.results ?? []).map(r => ({
    url: r.url, title: stripTags(r.title ?? ""), snippet: stripTags(r.description ?? ""), publishedDate: r.page_age,
  }));
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal, provider: Provider) {
  const res = await httpFetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(body), signal,
  });
  if (!res.ok) throw httpError(provider, res.status);
  return res.json();
}

function providerKey(provider: Provider): string {
  const env = getEnv();
  if (provider === env.SEARCH_PROVIDER) {
    // EXA_API_KEY (Exa's own name for it) works in place of SEARCH_API_KEY when Exa is primary.
    if (provider === "exa" && !env.SEARCH_API_KEY && env.EXA_API_KEY) return env.EXA_API_KEY;
    return requireEnv("SEARCH_API_KEY");
  }
  if (provider === "exa" && !env.SEARCH_FALLBACK_KEY && env.EXA_API_KEY) return env.EXA_API_KEY;
  return requireEnv("SEARCH_FALLBACK_KEY");
}

const httpError = (provider: string, status: number) =>
  Object.assign(new Error(`${provider} search failed: HTTP ${status}`), { status });

function isRetryable(err: unknown): boolean {
  const e = err as { status?: unknown; name?: unknown };
  if (typeof e?.status === "number") return e.status === 429 || e.status === 402 || e.status >= 500;
  return e?.name === "TimeoutError" || e?.name === "TypeError";   // timeout, or a network error
}

// 402/429/5xx (or a timeout) after the retries move the process to the fallback provider.
const switchesProvider = isRetryable;

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// ---- URLs and domains ----

// Strip utm_*, ref, fbclid and the fragment; force https; drop a trailing slash.
export function canonicalUrl(u: string): string {
  let x: URL;
  try { x = new URL(u.trim()); } catch { return u.trim(); }
  if (x.protocol !== "http:" && x.protocol !== "https:") return u.trim();
  for (const k of [...x.searchParams.keys()]) {
    if (/^utm_/i.test(k) || k === "ref" || k === "fbclid") x.searchParams.delete(k);
  }
  const path = x.pathname.replace(/\/+$/, "");
  const qs = x.searchParams.toString();
  return `https://${x.host}${path}${qs ? "?" + qs : ""}`;
}

export function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

export const hostMatches = (host: string, domain: string) => host === domain || host.endsWith("." + domain);

export function domainOf(url: string): string {
  return hostOf(url).replace(/^www\./, "");
}

export function isSnippetOnly(url: string): boolean {
  const host = hostOf(url);
  return getEnv().SNIPPET_ONLY_DOMAINS.some(d => hostMatches(host, d.toLowerCase()));
}

// People-data brokers are never a source (D31): their pages expose emails and phone numbers, which
// would then be shown as "evidence", and their "colleagues" lists aren't proof of where anyone
// works. Always blocked, whatever BLOCK_DOMAINS says.
export const DATA_BROKERS = [
  "rocketreach.co", "rocketreach.com", "zoominfo.com", "contactout.com", "signalhire.com", "apollo.io", "lusha.com",
  "leadiq.com", "adapt.io", "spokeo.com", "whitepages.com", "peoplefinders.com", "truepeoplesearch.com",
  "fastpeoplesearch.com", "radaris.com", "beenverified.com", "nuwber.com", "clustrmaps.com", "idcrawl.com", "wiza.co",
];

export function isBlocked(url: string): boolean {
  const host = hostOf(url);
  if (/(^|\.)pinterest\.[a-z.]+$/.test(host)) return true;
  if (DATA_BROKERS.some(d => hostMatches(host, d))) return true;
  if (getEnv().BLOCK_DOMAINS.some(d => hostMatches(host, d.toLowerCase()))) return true;
  if (/(^|\.)google\.[a-z.]+$/.test(host) && new URL(url).pathname.startsWith("/search")) return true;
  return SEARCH_ENGINE_HOSTS.some(d => hostMatches(host, d)) && /^\/(search|html)?$/.test(new URL(url).pathname.replace(/\/+$/, "") || "/");
}

export function toIsoDate(s: string | undefined | null): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString().slice(0, 10);
}

// Tests only.
export function resetSearchForTests() { sticky = false; }
