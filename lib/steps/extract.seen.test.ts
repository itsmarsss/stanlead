// D60 (orbit coverage fix 2): names that failed only the org check, or were cut by the per-page
// cap, are listed as seen. Never a person, never near, drawn, scored, in a path or counted.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reducer, initial } from "../../app/state";
import { knowNameRoute } from "../boosters";
import { pathGraph, peopleRows, seenRows } from "../client/people-list";
import { buildGraph, exactCounts, findPaths } from "../graph";
import { normName } from "../people";
import { applyKnow } from "../runner";
import { RunEventSchema } from "../schemas";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type ExaResult, type FakeWorld } from "../testing/fakeNet";
import type { RunEvent } from "../events";
import type { Seen } from "../types";
import { CUT, PEOPLE_URL, coverageRun, coverageWorld } from "../testing/coverage";
import { MAX_SEEN_PER_TARGET } from "./extract";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const MAYA = "maya-lee";
const SEEN = ["Ana Farrow", ...CUT];
const seenEvents = (events: RunEvent[]) => events.filter((e): e is Extract<RunEvent, { type: "person.seen" }> => e.type === "person.seen");
const isSeenName = (n: string) => SEEN.some(s => normName(s) === normName(n));

describe("person.seen (D60)", () => {
  it("lists the org-check failure and the capped names, with url and quote, and nothing else", async () => {
    const { ctx, events } = await coverageRun();
    const list = ctx.snap.seen?.[MAYA] ?? [];
    expect(list.map(s => [s.name, s.why])).toEqual([["Ana Farrow", "org_check"], ...CUT.map(n => [n, "cap"])]);
    for (const s of list) {
      expect(s.url).toBe(PEOPLE_URL);
      expect(s.quote).toContain(s.name);
    }
    // Quote not on the page, the focal person, A, a first name alone: never seen.
    for (const n of ["Bo Fake", "Maya Lee", "Kay Brooks", "Sam", "Zoe Quinn"]) expect(list.some(s => s.name === n)).toBe(false);
    const evs = seenEvents(events);
    expect(evs.map(e => [e.dId, e.seen.name])).toEqual(SEEN.map(n => [MAYA, n]));
    for (const e of evs) expect(RunEventSchema.safeParse(e).success).toBe(true);
  });

  it("is never a person, never near, never an edge, never in a path and never counted", async () => {
    const { ctx } = await coverageRun();
    const names = Object.values(ctx.snap.people).flatMap(p => [p.name, ...p.aliases]);
    expect(names.some(isSeenName)).toBe(false);
    for (const list of Object.values(ctx.snap.near)) for (const n of list) expect(isSeenName(ctx.snap.people[n.personId]?.name ?? "")).toBe(false);
    for (const e of ctx.snap.edges) for (const id of [e.from, e.to]) expect(isSeenName(ctx.snap.people[id]?.name ?? "")).toBe(false);

    // The honesty counts are the same as the verified data alone gives.
    expect(exactCounts(ctx.snap)).toEqual(exactCounts({ ...ctx.snap, seen: undefined } as typeof ctx.snap));
    expect(ctx.snap.stats.people).toBe(exactCounts(ctx.snap).people);

    ctx.snap.status = "ready";
    // Tap everyone who can be tapped: no path, score or graph node is a seen name.
    for (const id of Object.keys(ctx.snap.people)) if (id !== "a") applyKnow(ctx.run, { personId: id, closeness: 2 });
    // A seen name has no person id to tap.
    expect(applyKnow(ctx.run, { personId: "ana-farrow", closeness: 3 }).ok).toBe(false);
    const dIds = ctx.snap.targets.map(t => t.person.id);
    const paths = findPaths(buildGraph(ctx.snap.people, ctx.snap.edges), "a", dIds, ctx.snap.knows);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) for (const id of p.nodes) expect(isSeenName(ctx.snap.people[id]?.name ?? id)).toBe(false);
    const edges = Object.fromEntries(ctx.snap.edges.map(e => [e.id, e]));
    const g = pathGraph(ctx.snap.targets, ctx.snap.near, edges, ctx.snap.knows);
    for (const k of g.known) expect(isSeenName(ctx.snap.people[k.id]?.name ?? "")).toBe(false);
    const rows = peopleRows(ctx.snap.targets, ctx.snap.near, ctx.snap.suggested, {}, ctx.snap.knows, undefined, ctx.snap.people);
    for (const r of rows) expect(isSeenName(ctx.snap.people[r.id].name)).toBe(false);
  });

  it("skips anyone already in the index, keeps one entry per name and at most MAX_SEEN_PER_TARGET a target", async () => {
    const many = Array.from({ length: MAX_SEEN_PER_TARGET + 4 }, (_, i) => `Far Person${String.fromCharCode(65 + i)}x`);
    const lines = many.map(n => `${n} worked on the spring catalogue photo shoots last year.`);
    const w: FakeWorld = {
      ...coverageWorld,
      pages: { ...coverageWorld.pages!, [PEOPLE_URL]: htmlPage("People | Glow Recipe", [
        "Glow Recipe is a skincare brand founded in 2014.",
        ...Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1} talks about shipping, boxes, warehouses and seasonal schedules in plain words.`),
        "Dev Rao worked on the spring catalogue photo shoots last year.",
        ...lines,
      ]) },
      llm: (p, m) => {
        const k = orbitKey(p);
        if (k?.url === PEOPLE_URL && k.focal === "Maya Lee") return { people: [
          { name: "Dev Rao", handle: null, role: null, org: null, ring: "org", relation: "other", quote: "Dev Rao worked on the spring catalogue photo shoots last year." },
          ...many.map((n, i) => ({ name: n, handle: null, role: null, org: null, ring: "org", relation: "other", quote: lines[i] })),
          { name: many[0], handle: null, role: null, org: null, ring: "org", relation: "other", quote: lines[0] },
        ] };
        return coverageWorld.llm!(p, m);
      },
    };
    const { ctx } = await coverageRun(w);
    const list = ctx.snap.seen?.[MAYA] ?? [];
    expect(list.length).toBe(MAX_SEEN_PER_TARGET);
    expect(new Set(list.map(s => s.name)).size).toBe(list.length);
    expect(list.some(s => s.name === "Dev Rao")).toBe(false);         // already in the index (a target)
  });
});

describe("tapping a seen name runs the known-name check (#29)", () => {
  const ANA_LI: ExaResult = { url: "https://www.linkedin.com/in/anafarrow", title: "Ana Farrow - Packaging Designer - Glow Recipe | LinkedIn", text: "Packaging Designer at Glow Recipe." };

  it("with no proof, nothing is added or tapped and the name stays listed as unverified", async () => {
    const { ctx } = await coverageRun();
    ctx.snap.status = "ready";
    const before = structuredClone({ people: ctx.snap.people, near: ctx.snap.near, knows: ctx.snap.knows, edges: ctx.snap.edges });
    fakeNet({ search: () => [{ url: "https://x.example/p", title: "Party", text: "Ana Farrow spoke at a Glow Recipe launch party." }] });
    const r = await knowNameRoute(ctx.run, { dId: MAYA, name: "Ana Farrow" });
    expect(r.body).toEqual({ ok: false, reason: "couldn't confirm they work at Glow Recipe" });
    expect({ people: ctx.snap.people, near: ctx.snap.near, knows: ctx.snap.knows, edges: ctx.snap.edges }).toEqual(before);
    expect(seenRows(ctx.snap.targets, ctx.snap.seen!, ctx.snap.people).map(s => s.name)).toContain("Ana Farrow");
  });

  it("with proof, they join the org ring with that evidence, are tapped, and leave the seen list", async () => {
    const { ctx } = await coverageRun();
    ctx.snap.status = "ready";
    fakeNet({ search: (q, dom) => (/Ana Farrow/.test(q) && dom.includes("linkedin.com") ? [ANA_LI] : []) });
    const r = await knowNameRoute(ctx.run, { dId: MAYA, name: "Ana Farrow" });
    const body = r.body as { ok: boolean; person: { id: string; orgEvidence: unknown } };
    expect(body.ok).toBe(true);
    expect(body.person.orgEvidence).toEqual({ url: ANA_LI.url, quote: ANA_LI.title });   // the check's proof, never the seen quote
    expect(ctx.snap.near[MAYA]).toContainEqual({ personId: body.person.id, ring: "org" });
    expect(ctx.snap.knows[body.person.id]).toBeDefined();
    expect(seenRows(ctx.snap.targets, ctx.snap.seen!, ctx.snap.people).map(s => s.name)).not.toContain("Ana Farrow");
  });
});

describe("seenRows and the reducer", () => {
  const T = (id: string) => ({ person: { id, name: id, aliases: [], handles: [], urls: [] }, fit: 1, fitReason: "", sourceUrl: "", sourceQuote: "", named: false });
  const s = (name: string, url = "https://www.glow.example/about"): Seen => ({ name, url, quote: `${name} works on the toner line.`, why: "org_check" });

  it("lists each name once, in target order, with its host; drops anyone the index holds; filters by target", () => {
    const seen = { d2: [s("Nora Vance"), s("Theo Marsh")], d1: [s("Theo Marsh", "https://b.example/x")] };
    const people = { p1: { name: "Nora Vance", aliases: [] } };
    expect(seenRows([T("d1"), T("d2")], seen, {}).map(r => [r.name, r.dId, r.host]))
      .toEqual([["Theo Marsh", "d1", "b.example"], ["Nora Vance", "d2", "glow.example"]]);
    expect(seenRows([T("d1"), T("d2")], seen, people).map(r => r.name)).toEqual(["Theo Marsh"]);
    expect(seenRows([T("d1"), T("d2")], seen, {}, "d2").map(r => r.name)).toEqual(["Nora Vance", "Theo Marsh"]);
  });

  it("person.seen lands in state.seen only: no person, near, edge or stats change", () => {
    const e = { seq: 1, t: 0, type: "person.seen", dId: "d1", seen: s("Nora Vance") } as RunEvent;
    const n = reducer(initial, { type: "event", event: e });
    expect(n.seen).toEqual({ d1: [s("Nora Vance")] });
    expect([n.people, n.near, n.edges, n.knows, n.stats]).toEqual([initial.people, initial.near, initial.edges, initial.knows, initial.stats]);
  });
});
