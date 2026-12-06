import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, URL, llmReply, world } from "../../eval/fixtures/research/world";
import { findPaths, buildGraph } from "../graph";
import type { RunEvent } from "../events";
import { makeTestCtx } from "../testing/ctx";
import { emptySnapshot } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";
import { asideAnchor, asideQueries, pageAboutA } from "./aside";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const delayed = (html: string, ms: number) => async () => {
  await new Promise(r => setTimeout(r, ms));
  return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
};
const of = <T extends RunEvent["type"]>(evs: RunEvent[], t: T) => evs.filter((e): e is Extract<RunEvent, { type: T }> => e.type === t);

async function research(w: FakeWorld) {
  const net = fakeNet(w);
  const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit" });
  for (const s of [profile, spec, targets, orbit]) await s.run(ctx);
  return { net, ctx, events };
}

describe("A-side suggestions", () => {
  it.each([
    ["the orbit finds Jordan first", { [URL.collab]: delayed(PAGES[URL.collab], 150) }],
    ["the A side finds Jordan first", { [URL.panels]: delayed(PAGES[URL.panels], 150) }],
  ])("suggests a person in an orbit who is publicly linked to A, once, whichever is found first: %s", async (_name, slow) => {
    const { ctx, events } = await research({ ...world, pages: { ...PAGES, ...slow } });
    const maya = ctx.snap.targets[0].person.id;
    const jordan = Object.values(ctx.snap.people).find(p => p.name === "Jordan Park")!.id;
    const sug = of(events, "person.suggested").filter(e => e.personId === jordan);
    expect(sug.map(e => e.dId)).toEqual([maya]);
    const edge = ctx.snap.edges.find(e => e.id === sug[0].edgeId)!;
    expect(edge).toMatchObject({ from: "a", to: jordan, relation: "collaborated", evidenceUrl: URL.collab, evidenceVia: "page", pageDate: "2025-08-15" });
    expect(sug[0].edge).toEqual(edge);
    expect(ctx.snap.aLinked[jordan]).toBe(edge.id);
    expect(ctx.snap.suggested[jordan]).toEqual([{ dId: maya, edgeId: edge.id }]);
    // The A side is never shown as an orbit person on its own.
    expect(of(events, "person.near").filter(e => e.person.id === jordan).every(e => e.dId === maya)).toBe(true);
  });

  it("suggestions never create a path: only taps do", async () => {
    const { ctx } = await research(world);
    expect(Object.keys(ctx.snap.suggested).length).toBeGreaterThan(0);
    const g = buildGraph(ctx.snap.people, ctx.snap.edges);
    const ds = ctx.snap.targets.map(t => t.person.id);
    expect(findPaths(g, "a", ds, {})).toEqual([]);
    const jordan = Object.keys(ctx.snap.suggested).find(id => id !== ds[1])!;
    const tapped = findPaths(g, "a", ds, { [jordan]: { personId: jordan, closeness: 2, at: 1 } });
    expect(tapped.map(p => p.nodes)).toEqual([["a", jordan, ds[0]]]);
    // The public A–Jordan edge rides along as a receipt.
    expect(tapped[0].edges.some(e => e.id === ctx.snap.aLinked[jordan])).toBe(true);
  });

  it("reads at most 8 pages for the A side", async () => {
    let n = 0;
    const w: FakeWorld = {
      ...world,
      search: (q, d) => (/^"Kay Brooks"|^"kaybeauty"$/.test(q) ? Array.from({ length: 4 }, () => ({ url: `https://a-side.example/p${n++}`, title: "p" })) : world.search!(q, d)),
      pages: new Proxy(PAGES, { get: (t, k: string) => t[k] ?? (k.startsWith("https://a-side.example/") ? htmlPage("p", ["Kay Brooks wrote something long enough to keep for the reader here."]) : undefined) }),
      llm: llmReply,
    };
    const { net } = await research(w);
    const forA = net.llm.filter(c => orbitKey(c.prompt)?.focal === "Kay Brooks");
    expect(forA.length).toBeLessThanOrEqual(8);
    expect(forA.length).toBeGreaterThanOrEqual(4);
    for (const c of forA) expect(c.prompt).toContain('Do not return any "org" entries.');
    expect(forA[0].prompt).toContain("Kay Brooks may appear as: Kay Beauty, @kaybeauty");
  });

  it("asks for collabs and interviews by name, anchored, and the best handle for creators only", () => {
    const snap = emptySnapshot(PROFILE, GOAL);
    snap.people.a.handles = ["@kaybeauty"];
    expect(asideQueries(snap)).toEqual(['"Kay Brooks" collab OR collaboration OR "worked with" OR featuring YouTube beauty', '"Kay Brooks" podcast OR interview YouTube beauty']);
    snap.normalized = { aboutA: "", goal: { intent: GOAL, domain: "", constraints: [] }, aliases: [], handles: ["@kaybeauty"], orgs: [], isCreator: true, styleSamples: [] };
    expect(asideQueries(snap).at(-1)).toBe('"kaybeauty"');
    snap.people.a.name = "Kay";
    expect(asideQueries(snap)).toEqual(['"kaybeauty"']);
  });

  it("anchors on A's org first, else distinctive words from the about line", () => {
    const snap = emptySnapshot({ name: "Marcus Chen", about: "SaaS founder building tools for small clinics", links: [] }, GOAL);
    expect(asideAnchor(snap)).toBe("SaaS founder");
    expect(asideQueries(snap)).toEqual([
      '"Marcus Chen" collab OR collaboration OR "worked with" OR featuring SaaS founder',
      '"Marcus Chen" podcast OR interview SaaS founder',
    ]);
    snap.normalized = { aboutA: "", goal: { intent: GOAL, domain: "", constraints: [] }, aliases: [], handles: [], orgs: ["Ledgerly"], isCreator: false, styleSamples: [] };
    expect(asideQueries(snap)).toEqual([
      '"Marcus Chen" collab OR collaboration OR "worked with" OR featuring "Ledgerly"',
      '"Marcus Chen" podcast OR interview "Ledgerly"',
    ]);
  });

  it("skips the name searches when there is nothing to anchor on, instead of searching the bare name", () => {
    const bare = emptySnapshot({ name: "Priya Raman", links: [] }, GOAL);
    expect(asideAnchor(bare)).toBe("");
    expect(asideQueries(bare)).toEqual([]);
    const vague = emptySnapshot({ name: "Priya Raman", about: "I'm Priya, I love my work", links: [] }, GOAL);
    expect(asideQueries(vague)).toEqual([]);
  });

  it("rejects a link from an A-side page that names A in full but not A's handle, org or anchor words", async () => {
    const namesake = htmlPage("Night routine collab", ["Dr. Kay Brooks and Jordan Park filmed a nighttime skincare routine together for both channels."], [], "2025-08-15");
    const { ctx, events } = await research({ ...world, pages: { ...PAGES, [URL.collab]: namesake } });
    const jordan = Object.values(ctx.snap.people).find(p => p.name === "Jordan Park")!.id;
    expect(ctx.snap.rejected).toContainEqual({
      url: URL.collab, from: "a", to: "Jordan Park", reason: "not_about_a",
      quote: "Kay Brooks and Jordan Park filmed a nighttime skincare routine together for both channels.",
      detail: "the page doesn't mention your org, handle or links",
    });
    expect(ctx.snap.aLinked[jordan]).toBeUndefined();
    expect(ctx.snap.edges.some(e => e.from === "a" && e.to === jordan)).toBe(false);
    expect(of(events, "person.suggested").some(e => e.personId === jordan)).toBe(false);
  });
});

describe("pageAboutA (D35 follow-up: D30 for A's pages)", () => {
  const CARDIO = "https://heart.example/grand-rounds";
  const cardio = (extra = "") => ({
    url: CARDIO, title: "Grand rounds: heart failure",
    text: `Dr. Marcus Chen and Dr. Alan Wu presented new findings on heart failure at Toronto General. ${extra}`,
  });
  const marcus = (orgs: string[], about = "SaaS founder, Toronto") => {
    const snap = emptySnapshot({ name: "Marcus Chen", about, links: ["https://ledgerly.io"] }, GOAL);
    snap.normalized = { aboutA: "", goal: { intent: GOAL, domain: "", constraints: [] }, aliases: [], handles: [], orgs, isCreator: false, styleSamples: [] };
    return snap;
  };

  it("refuses a page that names A in full but not A's org (the cardiologist)", () => {
    expect(pageAboutA(marcus(["Ledgerly"]), cardio(), CARDIO, new Set())).toBe(false);
  });

  it("accepts the same page when it names A's org, from the profile or A's headline", () => {
    expect(pageAboutA(marcus(["Ledgerly"]), cardio("Ledgerly sponsored the session."), CARDIO, new Set())).toBe(true);
    const snap = marcus([]);
    snap.people.a.headline = "Founder of Ledgerly";
    expect(pageAboutA(snap, cardio(), CARDIO, new Set())).toBe(false);
    expect(pageAboutA(snap, cardio("Ledgerly sponsored the session."), CARDIO, new Set())).toBe(true);
  });

  it("accepts A's own links (and links on A's link-in-bio page) without the org", () => {
    const own = { url: "https://ledgerly.io/about", title: "About", text: "Marcus Chen and Jordan Park started this in 2022." };
    expect(pageAboutA(marcus(["Acme Analytics"]), own, own.url, new Set([own.url]))).toBe(true);
    expect(pageAboutA(marcus(["Acme Analytics"]), own, own.url, new Set())).toBe(false);
  });

  it("accepts a page naming one of A's handles", () => {
    const snap = marcus(["Ledgerly"]);
    snap.people.a.handles = ["@marcusbuilds"];
    expect(pageAboutA(snap, cardio("Follow @marcusbuilds for more."), CARDIO, new Set())).toBe(true);
  });

  it("with no org and no handle, needs every anchor word the search used, never a bare name", () => {
    const snap = marcus([]);
    expect(snap.people.a.org).toBeUndefined();
    // "Toronto" alone (one of the two anchor words) would still admit the cardiologist.
    expect(pageAboutA(snap, cardio(), CARDIO, new Set())).toBe(false);
    expect(pageAboutA(snap, cardio("He later became a SaaS founder."), CARDIO, new Set())).toBe(true);
    const bare = marcus([], "");
    expect(pageAboutA(bare, cardio("SaaS founder"), CARDIO, new Set())).toBe(false);
  });
});
