import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCacheForTests } from "./cache";
import { resetEnvForTests } from "./env";
import { setFetchForTests } from "./http";
import { RunHandle } from "./registry";
import { newSnapshot } from "./runner";
import { BREAKER_COOLDOWN_MS, BREAKER_TRIP, breakerState, canonicalUrl, isBlocked, parseSite, resetSearchForTests, search } from "./search";

type Seen = { url: string; method: string; headers: Headers; body?: Record<string, unknown> };

// Recorded-shape responses for each provider; they include an off-path LinkedIn URL so the
// /in/ filter is exercised on every provider.
const URLS = [
  "https://www.linkedin.com/in/example-maya/",
  "https://www.linkedin.com/company/glow-recipe",
  "https://ca.linkedin.com/in/example-dev?utm_source=x",
];
const exaBody = { results: URLS.map((url, i) => ({ url, title: `T${i}`, text: `S${i}`, publishedDate: "2025-06-02T00:00:00.000Z" })) };
const tavilyBody = { results: URLS.map((url, i) => ({ url, title: `T${i}`, content: `S${i}` })) };
const braveBody = { web: { results: URLS.map((url, i) => ({ url, title: `<strong>T${i}</strong>`, description: `S${i} &amp; more`, page_age: "2025-06-02T10:00:00" })) } };

function fake(routes: (s: Seen) => Response) {
  const seen: Seen[] = [];
  setFetchForTests(async (input, init) => {
    const s: Seen = { url: String(input), method: init?.method ?? "GET", headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    seen.push(s);
    return routes(s);
  });
  return seen;
}

function useProvider(p: string, fallback = "") {
  vi.stubEnv("SEARCH_PROVIDER", p);
  vi.stubEnv("SEARCH_API_KEY", "k-primary");
  vi.stubEnv("SEARCH_FALLBACK", fallback);
  vi.stubEnv("SEARCH_FALLBACK_KEY", fallback ? "k-fallback" : "");
  resetEnvForTests();
}

beforeEach(() => { clearCacheForTests(); resetSearchForTests(); });
afterEach(() => { setFetchForTests(undefined); vi.unstubAllEnvs(); resetEnvForTests(); });

const SITE_Q = 'site:linkedin.com/in "Creator Partnerships" "Glow Recipe"';

describe("search providers and site:", () => {
  it("exa: strips site:, passes includeDomains, keeps only /in/ URLs, marks snippetOnly", async () => {
    useProvider("exa");
    const seen = fake(() => Response.json(exaBody));
    const r = await search(SITE_Q, 5);
    expect(seen[0].url).toBe("https://api.exa.ai/search");
    expect(seen[0].headers.get("x-api-key")).toBe("k-primary");
    expect(seen[0].body).toMatchObject({ query: '"Creator Partnerships" "Glow Recipe"', numResults: 5, type: "auto", includeDomains: ["linkedin.com"] });
    expect(r.map(x => x.url)).toEqual(["https://www.linkedin.com/in/example-maya", "https://ca.linkedin.com/in/example-dev"]);
    expect(r.every(x => x.snippetOnly && x.provider === "exa" && x.publishedDate === "2025-06-02")).toBe(true);
  });

  it("exa: recommended request (highlights, objective) and highlights become the snippet", async () => {
    useProvider("exa");
    const seen = fake(() => Response.json({ results: [{ url: "https://example.com/team", title: "Team", highlights: ["Maya Lee leads creator partnerships.", "Jordan Park joined in 2024."] }] }));
    const r = await search("Glow Recipe team", 4, undefined, undefined, "Find people connected to Maya Lee");
    expect(seen[0].body).toEqual({ query: "Glow Recipe team", type: "auto", numResults: 4, objective: "Find people connected to Maya Lee", contents: { highlights: true } });
    expect(r[0].snippet).toBe("Maya Lee leads creator partnerships. … Jordan Park joined in 2024.");
  });

  it("exa: the objective is part of the cache key; no objective sends none", async () => {
    useProvider("exa");
    const seen = fake(() => Response.json(exaBody));
    await search("same query", 5, undefined, undefined, "goal one");
    await search("same query", 5, undefined, undefined, "goal one");
    await search("same query", 5, undefined, undefined, "goal two");
    await search("same query", 5);
    expect(seen).toHaveLength(3);
    expect(seen[2].body).not.toHaveProperty("objective");
  });

  it("exa: EXA_API_KEY works when SEARCH_API_KEY is empty", async () => {
    vi.stubEnv("SEARCH_PROVIDER", "exa");
    vi.stubEnv("SEARCH_API_KEY", "");
    vi.stubEnv("EXA_API_KEY", "k-exa");
    resetEnvForTests();
    const seen = fake(() => Response.json(exaBody));
    await search("anything at all", 5);
    expect(seen[0].headers.get("x-api-key")).toBe("k-exa");
  });

  it("tavily: include_domains and the /in/ filter", async () => {
    useProvider("tavily");
    const seen = fake(() => Response.json(tavilyBody));
    const r = await search(SITE_Q, 5);
    expect(seen[0].url).toBe("https://api.tavily.com/search");
    expect(seen[0].headers.get("authorization")).toBe("Bearer k-primary");
    expect(seen[0].body).toMatchObject({ query: '"Creator Partnerships" "Glow Recipe"', max_results: 5, search_depth: "basic", include_domains: ["linkedin.com"] });
    expect(r.map(x => x.url)).toEqual(["https://www.linkedin.com/in/example-maya", "https://ca.linkedin.com/in/example-dev"]);
  });

  it("brave: keeps site: in the query and still filters to /in/", async () => {
    useProvider("brave");
    const seen = fake(() => Response.json(braveBody));
    const r = await search(SITE_Q, 5);
    const u = new URL(seen[0].url);
    expect(u.origin + u.pathname).toBe("https://api.search.brave.com/res/v1/web/search");
    expect(u.searchParams.get("q")).toBe(SITE_Q);
    expect(seen[0].headers.get("x-subscription-token")).toBe("k-primary");
    expect(r.map(x => x.url)).toEqual(["https://www.linkedin.com/in/example-maya", "https://ca.linkedin.com/in/example-dev"]);
    expect(r[0]).toMatchObject({ title: "T0", snippet: "S0 & more" });
  });

  it("caches by provider + query + n", async () => {
    useProvider("exa");
    const seen = fake(() => Response.json({ results: [{ url: "https://a.example/x", title: "A", text: "a" }] }));
    await search("Glow Recipe team", 5);
    await search("  glow recipe   TEAM ", 5);
    expect(seen).toHaveLength(1);
    await search("Glow Recipe team", 3);
    expect(seen).toHaveLength(2);
  });

  it("drops blocked domains and de-duplicates canonical URLs", async () => {
    useProvider("exa");
    fake(() => Response.json({ results: [
      { url: "https://www.pinterest.ca/pin/1", title: "p", text: "" },
      { url: "https://www.quora.com/q", title: "q", text: "" },
      { url: "http://a.example/x/?utm_source=t#frag", title: "A", text: "" },
      { url: "https://a.example/x", title: "A again", text: "" },
    ] }));
    const r = await search("anything", 5);
    expect(r.map(x => x.url)).toEqual(["https://a.example/x"]);
    expect(r[0].snippetOnly).toBe(false);
  });

  it("retries 429 twice, then answers that query from the fallback", async () => {
    useProvider("exa", "tavily");
    const seen = fake(s => s.url.includes("exa.ai")
      ? new Response("slow down", { status: 429 })
      : Response.json({ results: [{ url: "https://b.example/y", title: "B", content: "b" }] }));
    const r = await search("first query", 5);
    expect(seen.filter(s => s.url.includes("exa.ai"))).toHaveLength(3);
    expect(r[0]).toMatchObject({ url: "https://b.example/y", provider: "tavily" });
    expect(breakerState()).toBe("closed");   // one failed call doesn't trip it
  });

  it("throws a clear error without a key", async () => {
    vi.stubEnv("SEARCH_API_KEY", "");
    resetEnvForTests();
    await expect(search("x y", 5)).rejects.toThrow(/SEARCH_API_KEY is not set/);
  });
});

describe("search breaker (#81)", () => {
  let exaUp = false;
  let seen: Seen[] = [];
  const exaCalls = () => seen.filter(s => s.url.includes("exa.ai")).length;
  // Fake timers: the retry backoff (0.5 s + 1.5 s) and the cooldown run on the fake clock.
  const settle = async <T>(p: Promise<T>) => { await vi.advanceTimersByTimeAsync(5_000); return p; };
  const tagsOf = (h: RunHandle) => h.events.flatMap(e => e.type === "debug" && e.detail.tag.startsWith("breaker:") ? [e.detail.tag] : []);
  const handle = () => new RunHandle(newSnapshot("r_breaker", { name: "Kay", links: [] }, "goal"));

  beforeEach(() => {
    vi.useFakeTimers();
    useProvider("exa", "tavily");
    exaUp = false;
    seen = fake(s => s.url.includes("exa.ai")
      ? exaUp ? Response.json({ results: [{ url: "https://a.example/x", title: "A", text: "a" }] }) : new Response("slow down", { status: 429 })
      : Response.json({ results: [{ url: "https://b.example/y", title: "B", content: "b" }] }));
  });
  afterEach(() => { vi.useRealTimers(); });

  async function trip(h?: RunHandle) {
    for (let i = 0; i < BREAKER_TRIP; i++) await settle(search(`burst ${i}`, 5, undefined, h));
    expect(breakerState()).toBe("open");
  }

  it("trips after consecutive primary failures, then skips the primary", async () => {
    const h = handle();
    await trip(h);
    expect(exaCalls()).toBe(3 * BREAKER_TRIP);
    expect(tagsOf(h)).toEqual(["breaker:open:exa->tavily"]);
    const r = await settle(search("while open", 5, undefined, h));
    expect(r[0].provider).toBe("tavily");
    expect(exaCalls()).toBe(3 * BREAKER_TRIP);
  });

  it("a success in between resets the failure count", async () => {
    await settle(search("fail 1", 5));
    exaUp = true;
    await settle(search("ok", 5));
    exaUp = false;
    await settle(search("fail 2", 5));
    expect(breakerState()).toBe("closed");
  });

  it("stays on the fallback for the cooldown, then probes the primary once", async () => {
    await trip();
    vi.advanceTimersByTime(BREAKER_COOLDOWN_MS - 15_000);   // trip() already moved the clock 10 s
    await settle(search("still cooling", 5));
    expect(breakerState()).toBe("open");
    const before = exaCalls();
    vi.advanceTimersByTime(10_000);
    const h = handle();
    await settle(search("probe", 5, undefined, h));
    expect(exaCalls() - before).toBe(1);                    // the probe makes one attempt, no retries
    expect(tagsOf(h)).toEqual(["breaker:half-open:exa", "breaker:open:exa->tavily"]);
  });

  it("half-open probe success closes the breaker and the primary answers again", async () => {
    await trip();
    vi.advanceTimersByTime(BREAKER_COOLDOWN_MS);
    exaUp = true;
    const h = handle();
    const r = await settle(search("probe", 5, undefined, h));
    expect(r[0].provider).toBe("exa");
    expect(breakerState()).toBe("closed");
    expect(tagsOf(h)).toEqual(["breaker:half-open:exa", "breaker:closed:exa"]);
    expect((await settle(search("next", 5)))[0].provider).toBe("exa");
  });

  it("half-open probe failure re-opens for another cooldown", async () => {
    await trip();
    vi.advanceTimersByTime(BREAKER_COOLDOWN_MS);
    const r = await settle(search("probe", 5));
    expect(r[0].provider).toBe("tavily");
    expect(breakerState()).toBe("open");
    const before = exaCalls();
    await settle(search("after failed probe", 5));
    expect(exaCalls()).toBe(before);
  });

  it("a primary cache hit (npm run warm) still answers while the breaker is open", async () => {
    exaUp = true;
    await settle(search("warmed query", 5));
    exaUp = false;
    await trip();
    const r = await settle(search("warmed query", 5));
    expect(r[0]).toMatchObject({ url: "https://a.example/x", provider: "exa" });
  });
});

describe("helpers", () => {
  it("canonicalUrl strips tracking, fragments, trailing slashes and forces https", () => {
    expect(canonicalUrl("http://Example.com/a/b/?utm_source=x&utm_medium=y&id=3#top")).toBe("https://example.com/a/b?id=3");
    expect(canonicalUrl("https://example.com/post?fbclid=abc&ref=tw")).toBe("https://example.com/post");
    expect(canonicalUrl("https://example.com/")).toBe("https://example.com");
    expect(canonicalUrl("https://example.com/x//")).toBe("https://example.com/x");
    expect(canonicalUrl("not a url")).toBe("not a url");
  });

  it("parseSite splits domain and path", () => {
    expect(parseSite('site:linkedin.com/in "Maya Lee"')).toEqual({ q: '"Maya Lee"', site: { domain: "linkedin.com", path: "/in" } });
    expect(parseSite("glow recipe site:glowrecipe.com")).toEqual({ q: "glow recipe", site: { domain: "glowrecipe.com", path: "" } });
    expect(parseSite("no operator")).toEqual({ q: "no operator" });
  });

  it("isBlocked covers pinterest.*, quora and search engine pages", () => {
    expect(isBlocked("https://pinterest.com/x")).toBe(true);
    expect(isBlocked("https://rocketreach.co/rachel-aaron-email_1")).toBe(true);
    expect(isBlocked("https://www.zoominfo.com/p/x")).toBe(true);
    expect(isBlocked("https://theorg.com/org/cocokind")).toBe(false);
    expect(isBlocked("https://www.google.com/search?q=x")).toBe(true);
    expect(isBlocked("https://www.bing.com/search?q=x")).toBe(true);
    expect(isBlocked("https://blog.google.com/post")).toBe(false);
    expect(isBlocked("https://glowrecipe.example/about")).toBe(false);
  });
});

describe("fallback without a key", () => {
  it("never diverts to a fallback provider that has no key; the primary is retried instead", async () => {
    vi.stubEnv("SEARCH_PROVIDER", "exa");
    vi.stubEnv("SEARCH_API_KEY", "k-primary");
    vi.stubEnv("SEARCH_FALLBACK", "tavily");
    vi.stubEnv("SEARCH_FALLBACK_KEY", "");
    vi.stubEnv("EXA_API_KEY", "");
    resetEnvForTests();
    let calls = 0;
    const seen = fake(() => (++calls <= 2 ? new Response("busy", { status: 503 }) : Response.json(exaBody)));
    const r = await search(SITE_Q, 5).catch(() => null);
    const r2 = await search("another query", 5);
    expect(seen.every(s => s.url.startsWith("https://api.exa.ai"))).toBe(true);
    expect(r2.length).toBeGreaterThan(0);
    expect(r === null || Array.isArray(r)).toBe(true);
  });
});
