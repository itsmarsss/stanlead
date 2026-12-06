// The page timing envelope (D37) on a fake clock: Jina hedged after 3 s, first good body wins,
// a 10 s per-page deadline that falls back to the snippet, aborts honoured, failures not cached.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCacheForTests, countCached } from "./cache";
import { fetchPage, HEDGE_MS, PAGE_DEADLINE_MS } from "./fetchPage";
import { setFetchForTests } from "./http";

const LONG = Array.from({ length: 8 }, (_, i) => `Paragraph ${i}: Maya Lee and Jordan Park spoke on a panel about creator trust.`).join("\n");
const SNIPPET = "Maya Lee leads creator partnerships at Glow Recipe. ".repeat(5);
const isJina = (u: string) => u.startsWith("https://r.jina.ai/");
const directBody = () => new Response(LONG, { headers: { "content-type": "text/plain" } });
const jinaBody = () => new Response(`Title: Panels\nMarkdown Content:\n${LONG}`);

type Call = { url: string; at: number; signal?: AbortSignal };

// Each leg answers after `ms` (Infinity: never, unless aborted); rejects with AbortError when its signal fires.
function fakeNet(delays: { direct: number; jina: number }, ignoreAbort = false) {
  const calls: Call[] = [];
  setFetchForTests((input, init) => {
    const url = String(input);
    const signal = init?.signal ?? undefined;
    calls.push({ url, at: Date.now(), signal });
    const ms = isJina(url) ? delays.jina : delays.direct;
    return new Promise<Response>((resolve, reject) => {
      if (Number.isFinite(ms)) setTimeout(() => resolve(isJina(url) ? jinaBody() : directBody()), ms);
      if (!ignoreAbort) signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })), { once: true });
    });
  });
  return calls;
}

// Runs fetchPage on the fake clock and reports when it resolved.
async function timed(p: Promise<unknown>, step = 250) {
  const start = Date.now();
  let done = false, value: unknown;
  p.then(v => { done = true; value = v; });
  for (let i = 0; i < 200 && !done; i++) await vi.advanceTimersByTimeAsync(step);
  return { done, value: value as Awaited<ReturnType<typeof fetchPage>>, ms: Date.now() - start };
}

beforeEach(() => {
  clearCacheForTests();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => { setFetchForTests(undefined); vi.useRealTimers(); });

describe("fetchPage timing (D37)", () => {
  it("direct slow, Jina fast: Jina starts at 3 s and its body is used within ~4 s", async () => {
    const calls = fakeNet({ direct: 60_000, jina: 500 });
    const r = await timed(fetchPage("https://slow.example/a", SNIPPET));
    expect(r.value).toMatchObject({ via: "jina", title: "Panels" });
    expect(r.ms).toBeLessThanOrEqual(HEDGE_MS + 1_000);
    const jina = calls.find(c => isJina(c.url))!;
    expect(jina.at - calls[0].at).toBe(HEDGE_MS);
    expect(calls[0].signal?.aborted).toBe(true);         // the losing direct read is aborted
  });

  it("both slow: the snippet by the 10 s deadline, cached 1 h only", async () => {
    fakeNet({ direct: Infinity, jina: Infinity }, true);  // even fetches that ignore their signal
    const r = await timed(fetchPage("https://slow.example/b", SNIPPET));
    expect(r.value).toMatchObject({ via: "snippet" });
    expect(r.ms).toBeGreaterThanOrEqual(PAGE_DEADLINE_MS);
    expect(r.ms).toBeLessThanOrEqual(PAGE_DEADLINE_MS + 250);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    const calls = fakeNet({ direct: 10, jina: 10 });
    expect((await timed(fetchPage("https://slow.example/b", SNIPPET))).value).toMatchObject({ via: "direct" });
    expect(calls).toHaveLength(1);
  });

  it("direct headers later than 5 s: direct gives up and Jina's body wins", async () => {
    const calls = fakeNet({ direct: 6_000, jina: 4_000 });
    const r = await timed(fetchPage("https://slow.example/c"));
    expect(r.value).toMatchObject({ via: "jina" });
    expect(r.ms).toBeLessThanOrEqual(HEDGE_MS + 4_000 + 250);
    expect(calls[0].signal?.aborted).toBe(true);
  });

  it("direct fast: direct is used and the hedged Jina read is aborted", async () => {
    const calls = fakeNet({ direct: 4_000, jina: 60_000 });
    const r = await timed(fetchPage("https://ok.example/a"));
    expect(r.value).toMatchObject({ via: "direct" });
    const jina = calls.find(c => isJina(c.url))!;
    expect(jina.signal?.aborted).toBe(true);
  });

  it("direct quick: Jina never starts", async () => {
    const calls = fakeNet({ direct: 200, jina: 200 });
    expect((await timed(fetchPage("https://ok.example/b"))).value).toMatchObject({ via: "direct" });
    await vi.advanceTimersByTimeAsync(PAGE_DEADLINE_MS);
    expect(calls.map(c => c.url)).toEqual(["https://ok.example/b"]);
  });

  it("honours the caller's signal: resolves null at once, aborts both legs, caches nothing", async () => {
    const calls = fakeNet({ direct: Infinity, jina: Infinity }, true);
    const ctl = new AbortController();
    const p = fetchPage("https://slow.example/d", SNIPPET, { signal: ctl.signal });
    await vi.advanceTimersByTimeAsync(HEDGE_MS + 500);
    ctl.abort();
    const r = await timed(p);
    expect(r.value).toBeNull();
    expect(r.ms).toBeLessThanOrEqual(250);
    expect(calls).toHaveLength(2);
    expect(calls.every(c => c.signal?.aborted)).toBe(true);
    expect(countCached("page")).toBe(0);
  });

  it("a deadline with no snippet is a failure, not a page: cached as failed for 1 h", async () => {
    fakeNet({ direct: Infinity, jina: Infinity }, true);
    const r = await timed(fetchPage("https://slow.example/e"));
    expect(r.value).toBeNull();
    expect(r.ms).toBeLessThanOrEqual(PAGE_DEADLINE_MS + 250);
    const calls = fakeNet({ direct: 10, jina: 10 });
    expect((await timed(fetchPage("https://slow.example/e"))).value).toBeNull();   // the cached failure
    expect(calls).toHaveLength(0);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    expect((await timed(fetchPage("https://slow.example/e"))).value).toMatchObject({ via: "direct" });
  });

  it("never requests a blocked host (data brokers, BLOCK_DOMAINS)", async () => {
    const calls = fakeNet({ direct: 10, jina: 10 });
    expect((await timed(fetchPage("https://rocketreach.co/maya-lee", SNIPPET))).value).toBeNull();
    expect((await timed(fetchPage("https://www.quora.com/q", SNIPPET))).value).toBeNull();
    expect(calls).toHaveLength(0);
    expect(countCached("page")).toBe(0);
  });
});
