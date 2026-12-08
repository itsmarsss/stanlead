// D56: her LinkedIn graph on the server: ingest / graph / status / jobs routes (owner isolation,
// batch caps), the connections sync writing her 1st degree, a run's 2nd-degree target becoming
// bridges (taps, labelled edges, paths; honesty stats unchanged), a 1st-degree target as a direct
// path, the after-run queue, and the chat's network tools on fakes. No linkedin.com anywhere.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatCtx, ChatEvent } from "./chat";
import { NETWORK_TOOLS } from "./chat-network";
import { parseToolCall } from "./chat";
import { TOOLS } from "./chat-tools";
import { forgetPeople } from "./crm";
import { db, saveSnapshot } from "./db";
import { resetEnvForTests } from "./env";
import { exactCounts } from "./graph";
import { resetLimitsForTests } from "./http";
import { applyGraph, connectedQuote, graphQuote, MAX_PENDING_JOBS, queueAfterRun, queueJob, status, watchGraph } from "./li-graph";
import { graphMatch, ingest, liUrl, lookup } from "./li-store";
import { registry, RunHandle } from "./registry";
import { createRun } from "./runner";
import type { Step } from "./steps/types";
import { rankPaths } from "./steps/6-rank";
import { emptySnapshot } from "./testing/ctx";
import { authForClaim } from "./testing/session";
import { resetNet, stubKeys } from "./testing/fakeNet";
import type { RunSnapshot, Target } from "./types";

const OWNER = "web:github.com/itsmarsss";
const CLAIM = "https://github.com/itsmarsss";
const OTHER = "https://github.com/someone-else";
const EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
// Signed in (D67) as the owner the request's old `owner` claim names; none: signed out.
const call = (url: string, init: RequestInit & { origin?: string } = {}) =>
  new Request(`http://localhost:3000${url}`, { ...init, headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", ...(init.origin ? { origin: init.origin } : {}), ...authForClaim(url, init.body) } });
const li = (slug: string) => `https://www.linkedin.com/in/${slug}/`;

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  registry.clear();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges; DELETE FROM runs; DELETE FROM run_events; DELETE FROM li_people; DELETE FROM li_links; DELETE FROM li_jobs;");
});

// Her graph: Cole and Ana are her connections; Maya (Glow Recipe) is 2nd degree through both.
const FIRSTS = [
  { url: li("cole-ashworth-1a2b3c"), name: "Cole Ashworth", headline: "PM at Lightspeed", degree: 1 as const },
  { url: li("ana-de-la-cruz-77"), name: "Ana de la Cruz", headline: "Host, Small Rooms Podcast", degree: 1 as const },
];
const MAYA_LI = li("maya-lee-glow");
const SECOND = { url: MAYA_LI, name: "Maya Lee", headline: "Creator Partnerships Lead at Glow Recipe", org: "Glow Recipe", location: "New York", degree: 2 as const };
const LINKS = [
  { a: MAYA_LI, b: li("cole-ashworth-1a2b3c"), bName: "Cole Ashworth", via: "shared" as const },
  { a: MAYA_LI, bName: "Ana de la Cruz", via: "shared" as const },   // no url in the insight line: resolved by name
];
const seed = () => ingest(OWNER, { people: [...FIRSTS, SECOND], links: LINKS });

describe("POST /api/li/ingest", () => {
  it("stores people and shared links for her only, with CORS for the extension", async () => {
    const { POST, OPTIONS } = await import("../app/api/li/ingest/route");
    const res = await POST(call("/api/li/ingest", { method: "POST", origin: EXT, body: JSON.stringify({ owner: CLAIM, people: [...FIRSTS, SECOND, { url: li("x-member"), name: "LinkedIn Member", degree: 2 }], links: LINKS }) }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(await res.json()).toMatchObject({ ok: true, people: 3, links: 2, newLinks: 2 });
    const [maya] = lookup(OWNER, { q: "Maya Lee" });
    expect(maya).toMatchObject({ name: "Maya Lee", degree: 2, org: "Glow Recipe", location: "New York" });
    expect(maya.bridges).toEqual([
      { name: "Cole Ashworth", url: li("cole-ashworth-1a2b3c"), headline: "PM at Lightspeed" },
      { name: "Ana de la Cruz", url: li("ana-de-la-cruz-77"), headline: "Host, Small Rooms Podcast" },
    ]);
    expect(lookup("web:github.com/someone-else", { q: "Maya" })).toEqual([]);
    expect(OPTIONS(call("/api/li/ingest", { method: "OPTIONS", origin: EXT })).status).toBe(204);
  });

  it("validates: batch caps, profile urls, degrees, owner, extra fields", async () => {
    const { POST } = await import("../app/api/li/ingest/route");
    const post = (b: unknown) => POST(call("/api/li/ingest", { method: "POST", body: JSON.stringify(b) }));
    const many = Array.from({ length: 201 }, (_, i) => ({ url: li(`p-${i}`), name: `Person Number${i}`, degree: 2 }));
    expect((await post({ owner: CLAIM, people: many })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: many.slice(0, 200) })).status).toBe(200);
    const links = Array.from({ length: 1001 }, (_, i) => ({ a: li(`p-${i % 200}`), bName: "Cole Ashworth", via: "shared" }));
    expect((await post({ owner: CLAIM, people: [], links })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: [{ url: "https://maya.example/", name: "Maya Lee", degree: 2 }] })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: [{ url: MAYA_LI, name: "Maya Lee", degree: 4 }] })).status).toBe(400);
    expect((await post({ owner: CLAIM, people: [], links: [{ a: MAYA_LI, via: "shared" }] })).status).toBe(400);
    expect((await post({ owner: "nobody", people: [] })).status).toBe(401);   // signed out
    expect((await post({ owner: CLAIM, people: [{ ...SECOND, email: "a@b.c" }] })).status).toBe(400);
  });

  it("never demotes her connection, and a link from someone she has never seen is dropped", () => {
    ingest(OWNER, { people: [{ ...FIRSTS[0] }] });
    ingest(OWNER, { people: [{ ...FIRSTS[0], degree: 2 }], links: [{ a: li("stranger"), bName: "Cole Ashworth", via: "shared" }] });
    expect(lookup(OWNER, { url: FIRSTS[0].url })[0].degree).toBe(1);
    expect(lookup(OWNER, { q: "stranger" })).toEqual([]);
    expect(liUrl("https://ca.linkedin.com/in/Maya-Lee-Glow?trk=x")).toBe(MAYA_LI);
  });
});

describe("GET /api/li/graph and /api/li/status", () => {
  it("answers by name, org or url, only for her", async () => {
    seed();
    const { GET } = await import("../app/api/li/graph/route");
    const get = async (q: string) => (await GET(call(`/api/li/graph?owner=${encodeURIComponent(CLAIM)}&${q}`, { origin: EXT }))).json() as Promise<{ people: { name: string; degree: number; bridges: unknown[] }[] }>;
    expect((await get("q=glow%20recipe")).people.map(p => [p.name, p.degree, p.bridges.length])).toEqual([["Maya Lee", 2, 2]]);
    expect((await get(`url=${encodeURIComponent(MAYA_LI)}`)).people).toHaveLength(1);
    expect((await get("q=cole")).people.map(p => p.name)).toEqual(["Cole Ashworth"]);
    expect((await GET(call(`/api/li/graph?owner=${encodeURIComponent(OTHER)}&q=maya`)).then(r => r.json())).people).toEqual([]);
    expect((await GET(call(`/api/li/graph?owner=${encodeURIComponent(CLAIM)}`))).status).toBe(400);
    expect((await GET(call("/api/li/graph?owner=nobody&q=maya"))).status).toBe(401);
  });

  it("counts by degree, the last sync and her jobs", async () => {
    seed();
    queueJob(OWNER, { kind: "index", keyword: "Shopify", degree: 2, source: "web" });
    const { GET } = await import("../app/api/li/status/route");
    const s = await (await GET(call(`/api/li/status?owner=${encodeURIComponent(CLAIM)}`))).json();
    expect(s).toMatchObject({ people: { 1: 2, 2: 1, 3: 0 }, links: 2, queued: 1, running: 0, jobs: [{ kind: "index", keyword: "Shopify", state: "pending", label: "Waiting to index your network around Shopify" }] });
    expect(typeof s.lastSync).toBe("number");
    const other = await (await GET(call(`/api/li/status?owner=${encodeURIComponent(OTHER)}`))).json();
    expect(other).toMatchObject({ people: { 1: 0, 2: 0, 3: 0 }, links: 0, jobs: [] });
  });
});

describe("/api/li/jobs", () => {
  it("queues once, lets her extension claim and report, and keeps owners apart", async () => {
    const { POST, GET } = await import("../app/api/li/jobs/route");
    const post = async (b: unknown) => { const r = await POST(call("/api/li/jobs", { method: "POST", origin: EXT, body: JSON.stringify(b) })); return { status: r.status, body: await r.json() }; };
    const a = await post({ owner: CLAIM, kind: "sync_connections" });
    expect(a.body).toMatchObject({ ok: true, queued: true, job: { kind: "sync_connections", state: "pending" } });
    expect((await post({ owner: CLAIM, kind: "sync_connections" })).body).toMatchObject({ queued: false, why: "already queued" });
    expect((await post({ owner: CLAIM, kind: "index" })).status).toBe(400);                         // no keyword
    expect((await post({ owner: CLAIM, kind: "index", keyword: "Shopify", maxPages: 11 })).status).toBe(400);
    const idx = await post({ owner: CLAIM, kind: "index", keyword: "Shopify", degree: 2 });
    expect(idx.body.job).toMatchObject({ maxPages: 5, degree: 2 });
    // Someone else can't see, claim or report her jobs.
    expect((await (await GET(call(`/api/li/jobs?owner=${encodeURIComponent(OTHER)}&claim=5`))).json()).jobs).toEqual([]);
    expect((await post({ owner: OTHER, id: a.body.job.id, state: "done" })).status).toBe(404);
    const claimed = (await (await GET(call(`/api/li/jobs?owner=${encodeURIComponent(CLAIM)}&claim=5`))).json()).jobs;
    expect(claimed.map((j: { kind: string; state: string }) => [j.kind, j.state])).toEqual([["sync_connections", "claimed"], ["index", "claimed"]]);
    expect((await (await GET(call(`/api/li/jobs?owner=${encodeURIComponent(CLAIM)}&claim=5`))).json()).jobs).toEqual([]);
    const run = await post({ owner: CLAIM, id: idx.body.job.id, state: "running", pages: 3, found: 30 });
    expect(run.body.job).toMatchObject({ state: "running", pages: 3, found: 30 });
    expect(status(OWNER).jobs.find(j => j.id === idx.body.job.id)?.label).toBe("Indexing your network around Shopify: 3 of 5 pages");
    await post({ owner: CLAIM, id: idx.body.job.id, state: "done", pages: 5, found: 48 });
    // Indexed this week: not again.
    expect((await post({ owner: CLAIM, kind: "index", keyword: "shopify", degree: 2 })).body).toMatchObject({ queued: false, why: "indexed recently" });
    expect((await post({ owner: CLAIM, kind: "index", keyword: "Shopify", degree: 3 })).body).toMatchObject({ queued: true });
  });

  it("caps waiting jobs, and gives back stale claims", async () => {
    for (let i = 0; i < MAX_PENDING_JOBS; i++) expect(queueJob(OWNER, { kind: "index", keyword: `Org ${i}`, source: "web" }).queued).toBe(true);
    expect(queueJob(OWNER, { kind: "index", keyword: "One more", source: "web" })).toMatchObject({ queued: false, why: expect.stringMatching(/already waiting/) });
    const { claimJobs } = await import("./li-graph");
    const t0 = Date.now();
    expect(claimJobs(OWNER, 2, t0)).toHaveLength(2);
    let n = 0;
    for (let i = 0; i < 5; i++) n += claimJobs(OWNER, 5, t0 + 60_000).length;
    expect(n).toBe(MAX_PENDING_JOBS - 2);
    // 31 minutes on, the two claimed first never reported: they're waiting again (the others are 30 minutes old exactly).
    expect(claimJobs(OWNER, 5, t0 + 31 * 60_000)).toHaveLength(2);
  });
});

describe("her connections sync writes her 1st degree", () => {
  it("POST /api/crm/import adds degree-1 people to her graph; forget-everything clears it", async () => {
    const { POST } = await import("../app/api/crm/import/route");
    const people = FIRSTS.map(({ url, name, headline }) => ({ url, name, headline }));
    expect((await POST(call("/api/crm/import", { method: "POST", body: JSON.stringify({ owner: CLAIM, people, source: "linkedin" }) }))).status).toBe(200);
    expect(status(OWNER).people).toEqual({ 1: 2, 2: 0, 3: 0 });
    forgetPeople(OWNER);
    expect(status(OWNER).people).toEqual({ 1: 0, 2: 0, 3: 0 });
  });
});

// ---- A fake run: A (Kenny), targets Maya (2nd degree) and Cole (her connection) ----

const MAYA = { id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], urls: [], org: "Glow Recipe", headline: "Creator Partnerships" };
const COLE = { id: "cole-ashworth@lightspeed", name: "Cole Ashworth", aliases: [], handles: [], urls: [li("cole-ashworth-1a2b3c")], org: "Lightspeed" };
const target = (p: typeof MAYA | typeof COLE): Target => ({ person: structuredClone(p), fit: 0.9, fitReason: "runs creator deals", sourceUrl: "https://glow.example/team", sourceQuote: `${p.name} leads creator partnerships.`, named: false });

function run(id: string, over: Partial<RunSnapshot> = {}): RunHandle {
  const snap: RunSnapshot = { ...emptySnapshot({ name: "Kenny Mars", links: [CLAIM] }, "creator deals at skincare brands"), id, runKey: id, createdAt: 1_000,
    status: "researching", ownerKey: OWNER, targets: [], ...over };
  snap.people[MAYA.id] = structuredClone(MAYA);
  snap.people[COLE.id] = structuredClone(COLE);
  saveSnapshot(snap);
  const h = new RunHandle(snap);
  registry.set(id, h);
  return h;
}
const tick = () => new Promise(r => setTimeout(r, 0));

describe("the graph as a run's search net", () => {
  it("a 2nd-degree target with two shared links: two taps, two labelled edges and two paths, the moment it's found", async () => {
    seed();
    const h = run("r_g");
    watchGraph(h);
    const before = exactCounts(h.snap);
    h.snap.targets.push(target(MAYA));
    h.emit({ type: "target.found", target: target(MAYA) });
    await tick();
    const cole = Object.values(h.snap.people).find(p => p.name === "Cole Ashworth" && p.id !== COLE.id) ?? h.snap.people[COLE.id];
    const ana = Object.values(h.snap.people).find(p => p.name === "Ana de la Cruz")!;
    for (const b of [cole, ana]) {
      expect(h.snap.knows[b.id]).toMatchObject({ closeness: 1, voiceNote: "Your LinkedIn connection" });
      expect(h.snap.edges).toEqual(expect.arrayContaining([
        expect.objectContaining({ from: MAYA.id, to: b.id, evidenceVia: "linkedin", evidenceQuote: graphQuote(b.name, "Maya Lee"), evidenceUrl: MAYA_LI }),
      ]));
    }
    expect(h.snap.edges.filter(e => e.from === MAYA.id && e.evidenceVia === "linkedin")).toHaveLength(2);
    const paths = rankPaths(h.snap).filter(p => p.nodes.at(-1) === MAYA.id && p.nodes.length === 3);
    expect(paths.map(p => p.nodes[1]).sort()).toEqual([ana.id, cole.id].sort());
    expect(paths.every(p => p.kind === "direct")).toBe(true);
    // Her own data: never counted as verified.
    expect(exactCounts(h.snap).edgesVerified).toBe(before.edgesVerified);
    expect(h.events.map(e => e.type)).toEqual(expect.arrayContaining(["person.near", "person.suggested", "step.progress", "stats"]));
    expect(h.events.find(e => e.type === "step.progress" && /Your LinkedIn: .* know Maya Lee/.test(e.message))).toBeTruthy();
    // Again: nothing doubles.
    const n = h.snap.edges.length;
    expect(applyGraph(h, MAYA.id)).toMatchObject({ degree: 2, tapped: 0 });
    expect(h.snap.edges.length).toBe(n);
  });

  it("through the real runner: a run created for her finds Maya and gets the bridges, then queues indexing when research ends", async () => {
    seed();
    const find: Step = { id: "targets", label: "Finding who can say yes", timeoutMs: 5_000, run: async ctx => {
      ctx.snap.people[MAYA.id] = structuredClone(MAYA);
      ctx.snap.targets.push(target(MAYA));
      ctx.run.emit({ type: "target.found", target: target(MAYA) });
      await tick();
    } };
    const h = createRun({ name: "Kenny Mars", links: [CLAIM] }, "creator deals at skincare brands", [find], OWNER);
    await h.phase1Done;
    await tick();
    const bridges = Object.values(h.snap.knows).map(k => h.snap.people[k.personId].name).sort();
    expect(bridges).toEqual(["Ana de la Cruz", "Cole Ashworth"]);
    expect(status(OWNER).jobs.map(j => j.keyword)).toEqual(["Glow Recipe"]);   // Maya is 2nd degree already: no name search
  });

  it("a 1st-degree target is tapped as hers: a direct, known path labelled as her LinkedIn", () => {
    seed();
    const h = run("r_1st", { targets: [target(COLE)] });
    expect(applyGraph(h, COLE.id)).toEqual({ dId: COLE.id, degree: 1, bridges: 0, tapped: 1 });
    expect(h.snap.knows[COLE.id]).toMatchObject({ closeness: 1, voiceNote: "Your LinkedIn connection" });
    expect(h.snap.edges).toEqual(expect.arrayContaining([expect.objectContaining({ from: "a", to: COLE.id, evidenceVia: "linkedin", evidenceQuote: connectedQuote("Cole Ashworth") })]));
    expect(rankPaths(h.snap).find(p => p.nodes.join(">") === `a>${COLE.id}`)).toMatchObject({ kind: "known" });
    expect(h.events.find(e => e.type === "step.progress" && e.message === "Your LinkedIn: you're connected to Cole Ashworth")).toBeTruthy();
  });

  it("matches by exact name with an agreeing org, never someone else's", () => {
    seed();
    expect(graphMatch(OWNER, { name: "Maya Lee", org: "Glow Recipe", urls: [] })?.degree).toBe(2);
    expect(graphMatch(OWNER, { name: "Maya Lee", org: "Topicals", urls: [] })).toBeUndefined();
    expect(graphMatch(OWNER, { name: "Lee", urls: [] })).toBeUndefined();
    expect(graphMatch("web:github.com/someone-else", { name: "Maya Lee", org: "Glow Recipe", urls: [] })).toBeUndefined();
  });

  it("does nothing without a graph, for another owner's run, or when taps are closed", () => {
    const h = run("r_none", { targets: [target(MAYA)] });
    expect(applyGraph(h, MAYA.id)).toEqual({ dId: MAYA.id, bridges: 0, tapped: 0 });
    seed();
    const o = run("r_other", { ownerKey: "web:github.com/someone-else", targets: [target(MAYA)] });
    expect(applyGraph(o, MAYA.id).tapped).toBe(0);
    const c = run("r_closed", { status: "ranking" as RunSnapshot["status"], targets: [target(MAYA)] });
    expect(applyGraph(c, MAYA.id).tapped).toBe(0);
  });

  it("after a run: indexes the targets' orgs and, by name, a target that isn't 1st/2nd", () => {
    seed();
    const DEV = { id: "dev-rao@topicals", name: "Dev Rao", aliases: [], handles: [], urls: [], org: "Topicals" };
    const h = run("r_after", { targets: [target(MAYA), target(COLE), { ...target(MAYA), person: structuredClone(DEV) }] });
    const jobs = queueAfterRun(h);
    expect(jobs.map(j => [j.keyword, j.degree, j.target ?? null, j.source])).toEqual([
      ["Glow Recipe", 2, null, "run"], ["Lightspeed", 2, null, "run"], ["Topicals", 2, null, "run"], ["Dev Rao Topicals", 2, "Dev Rao", "run"],
    ]);
    expect(queueAfterRun(h)).toEqual([]);   // already queued
  });
});

describe("chat tools on fakes", () => {
  function ctx(linkedin: boolean): { c: ChatCtx; events: ChatEvent[] } {
    const events: ChatEvent[] = [];
    return { events, c: { ownerKey: OWNER, links: [CLAIM], linkedin, signal: new AbortController().signal, emit: e => events.push(e),
      client: async () => ({ ok: false, error: "no browser" }), deps: { startRun: async () => null, now: () => 0 } } };
  }
  const tool = (n: string) => NETWORK_TOOLS.find(t => t.name === n)! as unknown as { run(c: ChatCtx, a: unknown): Promise<Record<string, unknown>> };

  it("network_lookup returns degree and bridges, with cards from her stored graph", async () => {
    seed();
    const { c, events } = ctx(false);
    const r = await tool("network_lookup").run(c, { org: "Glow Recipe" });
    expect(r).toMatchObject({ matches: 1, people: [{ name: "Maya Lee", degree: 2, bridges: ["Cole Ashworth", "Ana de la Cruz"] }] });
    const cards = events.flatMap(e => (e.type === "card" ? [e.card] : []));
    expect(cards).toEqual([expect.objectContaining({ kind: "person", name: "Maya Lee", sourceUrl: MAYA_LI, why: "2nd degree: Cole Ashworth and Ana de la Cruz know them (your LinkedIn)" })]);
    expect(await tool("network_lookup").run(c, { name: "Nobody Here" })).toMatchObject({ matches: 0, note: expect.stringMatching(/index_network/) });
  });

  it("network_status and index_network (LinkedIn on only)", async () => {
    seed();
    expect(await tool("network_status").run(ctx(false).c, {})).toMatchObject({ people: { first: 2, second: 1, third: 0 }, links: 2 });
    expect(parseToolCall(TOOLS, "index_network", { keyword: "Shopify" }, false)).toMatchObject({ ok: false });
    expect(parseToolCall(TOOLS, "network_lookup", { org: "Shopify" }, false)).toMatchObject({ ok: true });
    expect(await tool("index_network").run(ctx(true).c, { keyword: "Shopify" })).toMatchObject({ queued: true });
    expect(await tool("index_network").run(ctx(true).c, { keyword: "Shopify" })).toMatchObject({ queued: false, why: "already queued" });
    expect(status(OWNER).jobs.map(j => [j.keyword, j.source])).toEqual([["Shopify", "chat"]]);
  });
});
