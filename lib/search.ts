// Web search (dev/docs/05-pipeline.md § Web search): Exa, Tavily and Brave adapters, site:
// handling, URL canonicalisation, blocked and snippet-only domains, a fallback provider behind
// a circuit breaker, the cache and the search pool.
import { cacheKey, get, put } from "./cache";
import { getEnv, requireEnv } from "./env";
import { anySignal, httpFetch, sleep, timeoutSignal } from "./http";
import { pools } from "./limits";
import type { RunHandle } from "./registry";
import { profilePhoto, rememberProfilePhoto } from "./profile-photos";

export type SearchResult = {
  url: string; title: string; snippet: string; publishedDate?: string;
  provider: string; snippetOnly: boolean;   // true for SNIPPET_ONLY_DOMAINS (linkedin.com): never fetch
  image?: string;                            // additive: a LinkedIn profile result's own photo (Exa), see profile-photos.ts
};

export type Provider = "exa" | "tavily" | "brave";

type Site = { domain: string; path: string };
type Raw = { url: string; title: string; snippet: string; publishedDate?: string; image?: string };

const TIMEOUT_MS = 6_000;
const BACKOFF_MS = [500, 1500];
const SEARCH_ENGINE_HOSTS = ["google.com", "bing.com", "duckduckgo.com", "search.yahoo.com", "search.brave.com", "yandex.com", "baidu.com"];

// Circuit breaker on the primary provider (07 § Hosting, #81). Closed: every search tries the
// primary. After BREAKER_TRIP consecutive failed calls (each already retried) it opens and
// searches go to the fallback for BREAKER_COOLDOWN_MS. Then it's half-open: the next search
// probes the primary once (no retries), and its result closes or re-opens the breaker.
export const BREAKER_TRIP = 2;
export const BREAKER_COOLDOWN_MS = 60_000;
type BreakerState = "closed" | "open" | "half-open";
const breaker = { state: "closed" as BreakerState, failures: 0, openUntil: 0, probing: false };

export function breakerState(): BreakerState { return breaker.state; }

// `objective` is the goal this search serves (which pages should rank first, what to pull from
// them). Exa uses it to rank; every pipeline call passes one (dev/docs/05-pipeline.md § Web search).
export async function search(q: string, n = 5, signal?: AbortSignal, h?: RunHandle, objective?: string): Promise<SearchResult[]> {
  const env = getEnv();
  const query = q.trim().replace(/\s+/g, " ");
  const primary = env.SEARCH_PROVIDER;
  // A fallback with no key is no fallback: diverting to it turned two transient primary errors into
  // zero results for every search in the next minute (live, Dec 6: a run found no target at all).
  const fallback = env.SEARCH_FALLBACK && env.SEARCH_FALLBACK !== primary && hasKey(env.SEARCH_FALLBACK) ? env.SEARCH_FALLBACK : undefined;
  if (!fallback) return searchWith(primary, query, n, signal, h, objective);
  // A primary cache hit (e.g. from `npm run warm`) costs nothing, so it wins whatever the breaker says.
  const warm = cached(primary, query, n, h, objective);
  if (warm) return warm;
  if (breaker.state === "open" && Date.now() >= breaker.openUntil) setBreaker("half-open", primary, fallback, h, query);
  if (breaker.state === "open" || (breaker.state === "half-open" && breaker.probing)) return searchWith(fallback, query, n, signal, h, objective);
  const probe = breaker.state === "half-open";
  if (probe) breaker.probing = true;
  try {
    const r = await searchWith(primary, query, n, signal, h, objective, probe ? 0 : BACKOFF_MS.length);
    breaker.failures = 0;
    if (breaker.state !== "closed") setBreaker("closed", primary, fallback, h, query);
    return r;
  } catch (err) {
    if (!switchesProvider(err) || signal?.aborted) throw err;
    breaker.failures++;
    if (probe || (breaker.state === "closed" && breaker.failures >= BREAKER_TRIP)) setBreaker("open", primary, fallback, h, query);
    h?.emit({ type: "debug", kind: "search", detail: { tag: `fallback:${primary}->${fallback}`, cache: false, query } });
    return searchWith(fallback, query, n, signal, h, objective);
  } finally {
    if (probe) breaker.probing = false;
  }
}

function setBreaker(state: BreakerState, primary: Provider, fallback: Provider, h: RunHandle | undefined, query: string) {
  breaker.state = state;
  if (state === "open") breaker.openUntil = Date.now() + BREAKER_COOLDOWN_MS;
  if (state === "closed") breaker.failures = 0;
  const tag = state === "open" ? `breaker:open:${primary}->${fallback}` : `breaker:${state}:${primary}`;
  h?.emit({ type: "debug", kind: "search", detail: { tag, cache: false, query } });
  console.warn(`[search] breaker ${state} (primary ${primary}, fallback ${fallback})`);
}

// Keys are per provider (07 § Keys): providers return different results, and a result's
// `provider` field says where it came from. Changing this format also breaks scripts/doctor.ts.
function keyFor(provider: Provider, query: string, n: number, objective?: string): string {
  // Only Exa reads the objective, so it's part of Exa's cache key only.
  const obj = provider === "exa" && objective ? `:${objective.trim()}` : "";
  return cacheKey("search", `${provider}:${query.toLowerCase()}:${n}${obj}`);
}

function cached(provider: Provider, query: string, n: number, h?: RunHandle, objective?: string): SearchResult[] | undefined {
  const hit = get<SearchResult[]>(keyFor(provider, query, n, objective));
  if (!hit) return undefined;
  h?.emit({ type: "debug", kind: "search", detail: { tag: provider, cache: true, query } });
  const out = hit.filter(r => !isBlocked(r.url));   // a domain blocked after the result was cached
  remember(out);
  return out;
}

// Profile photos ride along with their results (cached ones too), for the people index to attach.
const remember = (rs: SearchResult[]) => { for (const r of rs) if (r.image) rememberProfilePhoto(r.url, r.image); };

// `retries` is 0 for a half-open probe: one attempt, so a still-broken primary costs little.
async function searchWith(provider: Provider, query: string, n: number, signal?: AbortSignal, h?: RunHandle, objective?: string, retries = BACKOFF_MS.length): Promise<SearchResult[]> {
  const hit = cached(provider, query, n, h, objective);
  if (hit) return hit;
  const key = keyFor(provider, query, n, objective);
  const { q, site } = parseSite(query);
  const t0 = Date.now();
  let raw: Raw[] | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      raw = await pools.search(() => callProvider(provider, provider === "brave" ? query : q, n, site, anySignal(signal, timeoutSignal(TIMEOUT_MS)), objective));
      break;
    } catch (err) {
      if (signal?.aborted || attempt >= retries || !isRetryable(err)) throw err;
      await sleep(BACKOFF_MS[attempt], signal);
    }
  }
  const results = clean(raw, provider, n, site);
  remember(results);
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
      ...(profilePhoto(url, r.image) ? { image: profilePhoto(url, r.image) } : {}),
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
    }, signal, provider) as { results?: { url: string; title?: string | null; highlights?: string[]; text?: string; publishedDate?: string | null; image?: string | null }[] };
    return (json.results ?? []).map(r => ({
      url: r.url, title: r.title ?? "",
      snippet: r.highlights?.length ? r.highlights.join(" … ") : r.text ?? "",
      publishedDate: r.publishedDate ?? undefined,
      ...(r.image ? { image: r.image } : {}),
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

function hasKey(provider: Provider): boolean {
  try { return !!providerKey(provider); } catch { return false; }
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

// 402/429/5xx (or a timeout) after the retries count against the primary (the breaker).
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
export function resetSearchForTests() { Object.assign(breaker, { state: "closed", failures: 0, openUntil: 0, probing: false }); }
