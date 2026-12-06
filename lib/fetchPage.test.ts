import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import { clearCacheForTests } from "./cache";
import { resetEnvForTests } from "./env";
import { assertFetchable, cleanText, extractDate, extractLinks, fetchPage, parseHtml, parseJina, readCapped } from "./fetchPage";
import { setFetchForTests } from "./http";
import { findName } from "./verify";

const para = (s: string) => `<p>${s}</p>`;
const LONG = Array.from({ length: 8 }, (_, i) => `Paragraph ${i}: Maya Lee and Jordan Park spoke on a panel about building brand-creator trust at Creator Week.`).join(" ");

const ARTICLE = `<!doctype html><html><head><title>Creator Week panels</title>
<meta property="article:published_time" content="2025-06-02T09:00:00Z">
<script type="application/ld+json">{"@context":"https://schema.org","datePublished":"2024-01-01"}</script>
<script>var junk = "not text";</script></head>
<body><nav><a href="/about">About</a><a href="https://other.example/x">Other</a><a href="mailto:a@b.c">Mail</a></nav>
<article><h1>Panels</h1>${para(LONG)}${para(LONG)}</article></body></html>`;

const doc = (html: string, url = "https://creatorweek.example/2025/panels") => new JSDOM(html, { url }).window.document;

function fake(handler: (url: string, init?: RequestInit) => Response) {
  const seen: string[] = [];
  setFetchForTests(async (input, init) => { seen.push(String(input)); return handler(String(input), init); });
  return seen;
}
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

beforeEach(() => { clearCacheForTests(); });
afterEach(() => { setFetchForTests(undefined); vi.useRealTimers(); vi.unstubAllEnvs(); resetEnvForTests(); });

describe("date extraction", () => {
  it("prefers article:published_time", () => {
    expect(extractDate(doc(ARTICLE))).toBe("2025-06-02");
  });
  it("falls back to JSON-LD datePublished (including @graph)", () => {
    expect(extractDate(doc(`<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":"Article","datePublished":"2024-03-05T10:00:00+00:00"}]}</script>`))).toBe("2024-03-05");
    expect(extractDate(doc(`<script type="application/ld+json">[{"datePublished":"2023-11-20"}]</script>`))).toBe("2023-11-20");
  });
  it("falls back to <time datetime>, then unknown", () => {
    expect(extractDate(doc(`<script type="application/ld+json">{bad json</script><time datetime="2022-08-09">Aug 9</time>`))).toBe("2022-08-09");
    expect(extractDate(doc(`<p>no date</p>`))).toBe("unknown");
  });
});

describe("link extraction", () => {
  it("returns absolute http(s) links only", () => {
    expect(extractLinks(doc(ARTICLE))).toEqual(["https://creatorweek.example/about", "https://other.example/x"]);
  });
  it("parses markdown links from Jina output", () => {
    const p = parseJina("Title: Kay\nURL Source: https://stan.store/kay\nPublished Time: 2025-01-02\nMarkdown Content:\nHi [IG](https://instagram.com/kaybeauty) and [rel](/x)");
    expect(p).toMatchObject({ title: "Kay", date: "2025-01-02", links: ["https://instagram.com/kaybeauty"] });
    expect(p.text).toContain("Hi [IG]");
  });
});

describe("parseHtml", () => {
  it("extracts title, readable text (no scripts), links and date", async () => {
    const p = await parseHtml(ARTICLE, "https://creatorweek.example/2025/panels");
    expect(p.title).toContain("Creator Week");
    expect(p.text).toContain("Maya Lee and Jordan Park spoke on a panel");
    expect(p.text).not.toContain("not text");
    expect(p.links).toHaveLength(2);
    expect(p.date).toBe("2025-06-02");
  });

  // Live, Dec 6: Veza's /about-us read as "Jamal HaymourCROLeads revenue strategy…", so no name matched.
  it("keeps block elements apart so team-card names and roles don't glue together", async () => {
    const raw = readFileSync(new URL("../eval/fixtures/pages/team-glued.html", import.meta.url), "utf8");
    const text = cleanText((await parseHtml(raw, "https://www.vezadigital.com/about-us")).text);
    expect(text).not.toMatch(/HaymourCRO|KatanicCEO|WebflowRuns|PartnerClutch/);
    expect(text).toContain("Jamal Haymour\nCRO\nLeads revenue strategy");
    expect(findName("Jamal Haymour", [], text)).toBeGreaterThanOrEqual(0);
    expect(findName("Luka Djolic", [], text)).toBeGreaterThanOrEqual(0);
  });

  it("doesn't split a sentence at inline elements", async () => {
    const p = await parseHtml(`<html><body><article>${para(`${LONG} With <a href="/x">Maya Lee</a> and <strong>Jordan Park</strong> on stage.`)}</article></body></html>`, "https://x.example/a");
    expect(p.text).toContain("With Maya Lee and Jordan Park on stage.");
  });
});

describe("cleanText", () => {
  it("collapses whitespace and drops short repeated boilerplate lines", () => {
    const raw = "Menu\n  Home  \nMenu\nThis   is a long enough line of actual content here.\nMenu\nHome\nHome";
    expect(cleanText(raw)).toBe("This is a long enough line of actual content here.");
  });
  it("keepShort keeps every short line, repeated or not", () => {
    expect(cleanText("Menu\nMenu\nBook a call\nMenu", [], true)).toBe("Menu\nMenu\nBook a call\nMenu");
  });
  it("caps at ~12k characters and keeps a window around a late focal name", () => {
    const filler = Array.from({ length: 400 }, (_, i) => `Filler sentence number ${i} without names.`).join("\n");
    const out = cleanText(filler + "\nHere Maya Lee hosted the panel.\n" + filler, ["Maya Lee"]);
    expect(out.length).toBeLessThanOrEqual(12_010);
    expect(out).toContain("Maya Lee hosted");
    expect(out.startsWith("Filler sentence number 0")).toBe(true);
  });
});

describe("readCapped", () => {
  it("stops reading at the cap", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { pulled++; c.enqueue(new Uint8Array(1024 * 1024).fill(97)); } });
    const text = await readCapped(new Response(stream), 2 * 1024 * 1024);
    expect(text.length).toBe(2 * 1024 * 1024);
    expect(pulled).toBeLessThan(5);
  });
});

describe("fetchPage", () => {
  it("never requests linkedin.com: snippet or null, and the guard throws", async () => {
    const seen = fake(() => { throw new Error("network must not be used"); });
    const p = await fetchPage("https://www.linkedin.com/in/example-maya", "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn");
    expect(p).toMatchObject({ via: "snippet", domain: "linkedin.com" });
    expect(await fetchPage("https://linkedin.com/in/x")).toBeNull();
    expect(seen).toEqual([]);
    expect(() => assertFetchable("https://uk.linkedin.com/in/x")).toThrow(/snippet-only/);
  });

  it("reads directly, sends a browser UA, and hits the cache the second time", async () => {
    let ua = "";
    const seen = fake((_u, init) => { ua = new Headers(init?.headers).get("user-agent") ?? ""; return html(ARTICLE); });
    const p = await fetchPage("https://creatorweek.example/2025/panels/?utm_source=x", undefined, { publishedDate: "2025-07-01" });
    expect(p).toMatchObject({ via: "direct", domain: "creatorweek.example", date: "2025-07-01", url: "https://creatorweek.example/2025/panels" });
    expect(ua).toMatch(/Chrome\//);
    await fetchPage("https://creatorweek.example/2025/panels");
    expect(seen).toHaveLength(1);
  });

  it("keepShort (A's own page) adds ownText with the bio Readability drops; text is unchanged", async () => {
    const stan = readFileSync(new URL("../eval/fixtures/pages/stan-store.html", import.meta.url), "utf8");
    const seen = fake(() => html(stan));
    const plain = await fetchPage("https://stan.store/kaybeauty");
    expect(plain).not.toHaveProperty("ownText");
    expect(plain!.text).not.toContain("tiny Toronto bathroom");
    // The cached page has no ownText, so a keepShort read fetches again and caches both.
    const own = await fetchPage("https://stan.store/kaybeauty", undefined, { keepShort: true });
    expect(own!.text).toBe(plain!.text);
    expect(own!.ownText).toContain("Honest skincare for oily and acne-prone skin, filmed in a tiny Toronto bathroom.");
    expect(own!.ownText).toContain("30 minutes on Zoom: we go through your shelf");
    expect(seen).toHaveLength(2);
    expect(await fetchPage("https://stan.store/kaybeauty", undefined, { keepShort: true })).toEqual(own);
    expect((await fetchPage("https://stan.store/kaybeauty"))!.text).toBe(plain!.text);
    expect(seen).toHaveLength(2);
  });

  it("doesn't cache a read that was aborted (step timeout, Find my path)", async () => {
    const ctl = new AbortController();
    const seen = fake(() => { ctl.abort(); throw Object.assign(new Error("aborted"), { name: "AbortError" }); });
    expect(await fetchPage("https://slow.example/a", undefined, { signal: ctl.signal })).toBeNull();
    fake(() => html(ARTICLE));
    expect(await fetchPage("https://slow.example/a")).toMatchObject({ via: "direct" });
    expect(seen).toHaveLength(1);
  });

  it("caches a failure for 1 hour only", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let up = false;
    const seen = fake(u => (up && !u.startsWith("https://r.jina.ai/") ? html(ARTICLE) : new Response("nope", { status: 500 })));
    expect(await fetchPage("https://down.example/a")).toBeNull();
    expect(seen).toEqual(["https://down.example/a", "https://r.jina.ai/https://down.example/a"]);
    up = true;
    expect(await fetchPage("https://down.example/a")).toBeNull();    // still the cached failure
    expect(seen).toHaveLength(2);
    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    expect(await fetchPage("https://down.example/a")).toMatchObject({ via: "direct" });
  });

  it("falls back to Jina for short pages, and goes straight to Jina for JINA_DOMAINS", async () => {
    const jinaBody = `Title: Post\nMarkdown Content:\n${LONG}\n[link](https://x.example/y)`;
    const seen = fake(u => (u.startsWith("https://r.jina.ai/") ? new Response(jinaBody) : html("<p>tiny</p>")));
    expect(await fetchPage("https://short.example/p")).toMatchObject({ via: "jina", title: "Post", links: ["https://x.example/y"] });
    expect(await fetchPage("https://x.com/kaybeauty/status/1")).toMatchObject({ via: "jina" });
    expect(seen).toEqual(["https://short.example/p", "https://r.jina.ai/https://short.example/p", "https://r.jina.ai/https://x.com/kaybeauty/status/1"]);
  });

  it("uses a long snippet as the last resort, and skips non-HTML", async () => {
    fake(u => (u.startsWith("https://r.jina.ai/") ? new Response("", { status: 451 }) : new Response("%PDF", { headers: { "content-type": "application/pdf" } })));
    const snippet = "Maya Lee leads creator partnerships at Glow Recipe. ".repeat(5);
    expect(await fetchPage("https://doc.example/file.pdf", snippet, { title: "Glow Recipe team" })).toMatchObject({ via: "snippet", title: "Glow Recipe team" });
    expect(await fetchPage("https://doc.example/other.pdf", "too short")).toBeNull();
  });

  it("drops a redirect to linkedin.com without requesting it", async () => {
    const seen = fake(u => (u.startsWith("https://r.jina.ai/") ? new Response("", { status: 404 }) : new Response(null, { status: 302, headers: { location: "https://www.linkedin.com/in/someone" } })));
    expect(await fetchPage("https://short.link/abc")).toBeNull();
    expect(seen.some(u => u.startsWith("https://www.linkedin.com"))).toBe(false);
  });

  it("drops a redirect to a people-data broker without requesting it", async () => {
    const seen = fake(u => (u.startsWith("https://r.jina.ai/") ? new Response("", { status: 404 })
      : u.startsWith("https://short.link/") ? new Response(null, { status: 302, headers: { location: "https://www.short.link/hop" } })
      : new Response(null, { status: 301, headers: { location: "https://www.rocketreach.co/maya-lee-email" } })));
    expect(await fetchPage("https://short.link/broker")).toBeNull();
    expect(seen).toContain("https://www.short.link/hop");
    expect(seen.some(u => u.includes("rocketreach"))).toBe(false);
  });
});
