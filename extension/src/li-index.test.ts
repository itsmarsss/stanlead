// D56: her LinkedIn graph's job runner with fake deps: no browser, no linkedin.com. Pages come from
// the constructed fixtures through the real reader (li-net.ts networkRead).
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { LinkedInIndexer, MAX_SESSION_JOBS, type IndexDeps, type IndexJob, type IndexStatus, type JobPatch } from "./li-index";
import { networkRead, networkSearchUrl, OWN_PROFILE_URL, type NetworkRead } from "./li-net";
import type { PageCmd } from "./li-read";

const html = (name: string) => readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), "utf8");
const doc = (name: string) => new JSDOM(html(name)).window.document;
const WALL: NetworkRead = { ok: true, url: "https://www.linkedin.com/checkpoint/challenge/", title: "Security Verification | LinkedIn", text: "Let's do a quick security check", kind: "other", cards: [], next: false };

function harness(pageFor: (url: string, n: number) => NetworkRead, o: { pagesLeft?: number; syncRead?: number; syncStatus?: string } = {}) {
  const opened: string[] = [], cmds: PageCmd[] = [], ingests: Parameters<IndexDeps["ingest"]>[0][] = [], reports: [string, JobPatch][] = [], queued: unknown[] = [], statuses: IndexStatus[] = [];
  let url = "", n = 0, left = o.pagesLeft ?? 60, closed = 0;
  let done!: () => void;
  const finished = new Promise<void>(r => { done = r; });
  const ix = new LinkedInIndexer({
    open: async u => { opened.push(u); url = u; n = 0; },
    read: async () => pageFor(url, n),
    page: async c => { cmds.push(c); if (c.op === "click") { n++; return { ok: true, clicked: "next" }; } return { ok: true, scrolled: true }; },
    close: async () => { closed++; done(); },
    ingest: async b => { ingests.push(b); return {}; },
    report: async (id, p) => { reports.push([id, p]); return {}; },
    queue: async j => { queued.push(j); return {}; },
    sync: async (_cap, progress) => { progress(o.syncRead ?? 3); return { read: o.syncRead ?? 3, saved: o.syncRead ?? 3, status: o.syncStatus ?? "Done", stopped: !!o.syncStatus }; },
    pagesLeft: async () => left,
    spend: async () => { left--; },
    sleep: async () => {},
    emit: s => statuses.push(s),
  });
  return { ix, opened, cmds, ingests, reports, queued, statuses, finished, closedCount: () => closed };
}

const S2 = networkSearchUrl("Shopify", 2);
const read2 = (url: string, n: number): NetworkRead => {
  const r = networkRead(doc("linkedin-search-2nd.html"), url) as NetworkRead;
  // Page 2: one new person, and no Next.
  return n === 0 ? r : { ...r, next: false, cards: [{ name: "Ana Bell", url: "https://www.linkedin.com/in/ana-bell/", degree: 2, mutuals: [{ name: "Cole Atkinson" }] }] };
};

describe("LinkedInIndexer: index around a keyword", () => {
  it("reads the 2nd-degree search page by page with the page's own Next, posting people and shared links", async () => {
    const h = harness(read2);
    const job: IndexJob = { id: "lij_1", kind: "index", keyword: "Shopify", degree: 2, maxPages: 5 };
    h.ix.add([job]);
    await h.finished;
    expect(h.opened).toEqual([S2]);
    expect(h.cmds.filter(c => c.op === "click")).toEqual([{ op: "click", control: "next" }]);
    // D59: each page is scrolled to its bottom (its last cards and Next render late) before it is read
    expect(h.cmds.filter(c => c.op === "scroll")).toEqual([{ op: "scroll", to: "bottom" }, { op: "scroll", to: "bottom" }]);
    expect(h.ingests).toHaveLength(2);
    const first = h.ingests[0];
    expect(first.people.map(p => [p.name, p.degree])).toEqual([["Paul Nuschke", 2], ["Leonice Cheung", 2], ["Keith Dell", 2]]);
    // Insight names are links from the result person to her connections, never results.
    expect(first.people.map(p => p.name)).not.toContain("Cole Atkinson");
    expect(first.links).toEqual([
      { a: "https://www.linkedin.com/in/paul-nuschke/", bName: "Ana de la Cruz", via: "shared" },
      { a: "https://www.linkedin.com/in/paul-nuschke/", bName: "Cole Atkinson", via: "shared" },
      { a: "https://www.linkedin.com/in/leonice-cheung/", b: "https://www.linkedin.com/in/cole-atkinson-1a2b3c/", bName: "Cole Atkinson", via: "shared" },
      { a: "https://www.linkedin.com/in/keith-dell-55/", b: "https://www.linkedin.com/in/priya-shah-9/", bName: "Priya Shah", via: "shared" },
      { a: "https://www.linkedin.com/in/keith-dell-55/", b: "https://www.linkedin.com/in/dev-rao-42/", bName: "Dev Rao", via: "shared" },
    ]);
    expect(h.reports.at(-1)).toEqual(["lij_1", { state: "done", pages: 2, found: 4 }]);
    expect(h.statuses.map(s => s.label)).toContain("Indexing your network around Shopify: 1 of 5 pages");
    expect(h.statuses.at(-1)).toMatchObject({ state: "idle" });
  });

  it("stops at the page cap per keyword", async () => {
    let k = 0;
    const h = harness((url) => ({ ...(networkRead(doc("linkedin-search-2nd.html"), url) as NetworkRead), cards: [{ name: `Person Number${k}`, url: `https://www.linkedin.com/in/p-${k++}/`, mutuals: [] }] }));
    h.ix.add([{ id: "lij_2", kind: "index", keyword: "Shopify", degree: 2, maxPages: 3 }]);
    await h.finished;
    expect(h.ingests).toHaveLength(3);
    expect(h.cmds.filter(c => c.op === "click")).toHaveLength(2);
    expect(h.reports.at(-1)).toEqual(["lij_2", { state: "done", pages: 3, found: 3 }]);
  });

  it("stops at the daily page cap", async () => {
    const h = harness(read2, { pagesLeft: 1 });
    h.ix.add([{ id: "lij_3", kind: "index", keyword: "Shopify", degree: 2, maxPages: 5 }]);
    await h.finished;
    expect(h.ingests).toHaveLength(1);
    expect(h.reports.at(-1)).toEqual(["lij_3", { state: "done", pages: 1, found: 3, note: "today's page cap is reached" }]);
  });

  it("reads one 3rd+ page when a target isn't 2nd degree, storing them at degree 3 with no links", async () => {
    const S3 = networkSearchUrl("Maya Lee Glow Recipe", 3);
    const h = harness(url => (url === S3 ? networkRead(doc("linkedin-search-3rd.html"), url) as NetworkRead : { ...(networkRead(doc("linkedin-search-2nd.html"), url) as NetworkRead), next: false, cards: [] }));
    h.ix.add([{ id: "lij_4", kind: "index", keyword: "Maya Lee Glow Recipe", degree: 2, target: "Maya Lee" }]);
    await h.finished;
    expect(h.opened).toEqual([networkSearchUrl("Maya Lee Glow Recipe", 2), S3]);
    expect(h.ingests[1].people.map(p => [p.name, p.degree])).toEqual([["Maya Lee", 3], ["Maya Lee, CPA", 3]]);
    expect(h.ingests[1].links).toEqual([]);
  });

  it("stops at a wall, sends nothing from it, and gives the jobs it didn't start back", async () => {
    const h = harness(() => WALL);
    h.ix.add([{ id: "lij_5", kind: "index", keyword: "Shopify" }, { id: "lij_6", kind: "index", keyword: "Waterloo" }]);
    await h.finished;
    expect(h.ingests).toEqual([]);
    expect(h.reports).toEqual(expect.arrayContaining([["lij_5", { state: "failed", note: expect.stringMatching(/^LinkedIn showed /) }], ["lij_6", { state: "pending" }]]));
    expect(h.statuses.at(-1)).toMatchObject({ state: "stopped", label: expect.stringMatching(/Nothing was sent from that page/) });
  });

  it("takes at most MAX_SESSION_JOBS jobs a session", () => {
    const h = harness(read2);
    const jobs = Array.from({ length: MAX_SESSION_JOBS + 3 }, (_, i) => ({ id: `j${i}`, kind: "index" as const, keyword: `Org ${i}` }));
    expect(h.ix.add(jobs)).toBe(MAX_SESSION_JOBS);
    expect(h.ix.room()).toBe(0);
    h.ix.stop();
  });
});

describe("LinkedInIndexer: sync, then her company and school", () => {
  it("syncs her connections, reads her own top card, and queues 2nd-degree indexing for them", async () => {
    const h = harness(url => networkRead(doc("linkedin-profile.html"), url === OWN_PROFILE_URL ? "https://www.linkedin.com/in/leonice-cheung/" : url) as NetworkRead, { syncRead: 120 });
    h.ix.add([{ id: "lij_s", kind: "sync_connections" }]);
    await h.finished;
    expect(h.opened).toEqual([OWN_PROFILE_URL]);
    expect(h.queued).toEqual([
      { kind: "index", keyword: "Shopify", degree: 2, source: "onboarding" },
      { kind: "index", keyword: "University of Waterloo", degree: 2, source: "onboarding" },
    ]);
    expect(h.reports.at(-1)).toEqual(["lij_s", { state: "done", pages: 0, found: 120, note: "then indexing around Shopify, University of Waterloo" }]);
  });
  it("a sync that hit a wall fails and queues nothing", async () => {
    const h = harness(() => WALL, { syncStatus: "Stopped at LinkedIn's sign-in or security check. Nothing was sent from that page." });
    h.ix.add([{ id: "lij_w", kind: "sync_connections" }]);
    await h.finished;
    expect(h.queued).toEqual([]);
    expect(h.reports.at(-1)).toEqual(["lij_w", { state: "failed", note: "LinkedIn showed LinkedIn's sign-in or security check" }]);
  });
});
