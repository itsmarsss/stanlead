// D58: A's own links get one Jina-only retry when the read failed. A good body is cached as the
// page (replacing the cached failure); a miss writes nothing (rule 5); never linkedin.com (rule 6).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearCacheForTests, countCached } from "./cache";
import { fetchPage, retryViaJina } from "./fetchPage";
import { setFetchForTests } from "./http";
import { makeTestCtx } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import { ownPageOrJina } from "./steps/aside";

const SITE = "https://portfolio.example/kay";
const BIO = Array.from({ length: 6 }, (_, i) => `Line ${i}: Kay Brooks builds apps for startups and wrote about it with Jordan Park.`).join("\n");
const jinaBody = (text: string) => `Title: Kay's portfolio\n\nURL Source: ${SITE}\n\nMarkdown Content:\n${text}\n`;

function fake(jina: Record<string, string>) {
  const seen: string[] = [];
  setFetchForTests(async input => {
    const url = String(input);
    seen.push(url);
    if (/linkedin\.com/i.test(url)) throw new Error(`linkedin.com must never be requested: ${url}`);
    if (url.startsWith("https://r.jina.ai/")) {
      const body = jina[url.slice("https://r.jina.ai/".length)];
      return body === undefined ? new Response("no", { status: 503 }) : new Response(body, { status: 200 });
    }
    return new Response("down", { status: 500 });
  });
  return seen;
}

beforeEach(() => clearCacheForTests());
afterEach(() => { setFetchForTests(undefined); resetNet(); });

describe("retryViaJina (D58)", () => {
  it("caches a good body as the page, replacing a cached failure", async () => {
    fake({});
    expect(await fetchPage(SITE)).toBeNull();               // direct 500, Jina 503: cached as failed
    fake({ [SITE]: jinaBody(BIO) });
    const page = await retryViaJina(SITE);
    expect(page).toMatchObject({ url: SITE, via: "jina", title: "Kay's portfolio" });
    const seen = fake({});
    expect((await fetchPage(SITE))?.text).toContain("Kay Brooks builds apps");   // from the cache
    expect(seen).toEqual([]);
  });

  it("a short or failed body returns null and caches nothing new", async () => {
    // steric-tsui.com through Jina (Dec 6): a click-to-start portfolio, 43 characters of text.
    fake({ [SITE]: jinaBody("Welcome to my portfoilo! Click to start...") });
    expect(await retryViaJina(SITE)).toBeNull();
    expect(countCached("page")).toBe(0);
    fake({});
    expect(await retryViaJina(SITE)).toBeNull();
    expect(countCached("page")).toBe(0);
  });

  it("never asks Jina for a linkedin.com page", async () => {
    const seen = fake({});
    expect(await retryViaJina("https://www.linkedin.com/in/kaybrooks")).toBeNull();
    expect(seen).toEqual([]);
  });
});

describe("A's own links (D58)", () => {
  beforeEach(() => stubKeys());

  it("a link whose read failed (cached for an hour in step 1) is retried through Jina, then read from the cache", async () => {
    fakeNet({});
    expect(await fetchPage(SITE)).toBeNull();                 // step 1: direct and Jina both failed
    const net = fakeNet({ jina: { [SITE]: jinaBody(BIO) } });
    const { ctx, events } = makeTestCtx({ profile: { name: "Kay Brooks", about: "", links: [SITE] } });
    await ownPageOrJina(ctx, SITE);
    expect(net.all).toEqual([`https://r.jina.ai/${SITE}`]);   // one retry, Jina only
    expect(events.some(e => e.type === "debug" && e.detail.tag === "jina-retry")).toBe(true);
    expect((await fetchPage(SITE))?.via).toBe("jina");
  });

  it("a link read fine is not retried", async () => {
    const net = fakeNet({ pages: { [SITE]: `<html><body><p>${BIO}</p></body></html>` } });
    const { ctx, events } = makeTestCtx({ profile: { name: "Kay Brooks", about: "", links: [SITE] } });
    await ownPageOrJina(ctx, SITE);
    expect(events.some(e => e.type === "debug" && e.detail.tag.startsWith("jina-retry"))).toBe(false);
    expect(net.all.filter(u => u.startsWith("https://r.jina.ai/"))).toEqual([]);
  });

  it("never touches linkedin.com", async () => {
    const net = fakeNet({});
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", about: "", links: [] } });
    await ownPageOrJina(ctx, "https://www.linkedin.com/in/kaybrooks");
    expect(net.all).toEqual([]);
  });
});
