import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { knowNameRoute, orgMatches, proveAtOrg } from "./boosters";
import { buildGraph, findPaths } from "./graph";
import { RunHandle } from "./registry";
import type { SearchResult } from "./search";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys, type ExaResult } from "./testing/fakeNet";
import type { RunSnapshot, Target } from "./types";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const MAYA = { id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], urls: [], org: "Glow Recipe", headline: "Creator Partnerships Manager" };
const TARGET: Target = { person: MAYA, fit: 0.9, fitReason: "runs creator deals", sourceUrl: "https://glow.example/team", sourceQuote: "Maya Lee leads creator partnerships at Glow Recipe.", named: false };

function handle(over: Partial<RunSnapshot> = {}): RunHandle {
  const snap: RunSnapshot = { ...emptySnapshot({ name: "Kay Brooks", links: [] }, "a creator deal"), status: "ready", targets: [TARGET], ...over };
  snap.people[MAYA.id] = structuredClone(MAYA);
  return new RunHandle(snap);
}

const li = (title: string, url: string, snippet = ""): SearchResult => ({ url, title, snippet, provider: "exa", snippetOnly: true });
const web = (url: string, snippet: string): SearchResult => ({ url, title: "Team", snippet, provider: "exa", snippetOnly: false });

describe("orgMatches", () => {
  it("ignores suffixes and accepts an org with extra words", () => {
    expect(orgMatches("Glow Recipe Inc.", "glow recipe")).toBe(true);
    expect(orgMatches("Glow Recipe Skincare", "Glow Recipe")).toBe(true);
    expect(orgMatches("Glowbox", "Glow Recipe")).toBe(false);
    expect(orgMatches("", "Glow Recipe")).toBe(false);
  });
});

describe("proveAtOrg (#29)", () => {
  const SAM = "https://www.linkedin.com/in/samortiz";
  it("accepts a LinkedIn title whose name and org match", () => {
    const p = proveAtOrg("sam ortiz", "Glow Recipe", [li("Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", SAM)]);
    expect(p).toEqual({ name: "Sam Ortiz", headline: "Brand Manager", url: SAM, quote: "Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn" });
  });
  it("rejects a title at another org, another person's title, and a company page", () => {
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Sam Ortiz - Brand Manager - Topicals | LinkedIn", SAM)])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Sam Ortega - Brand Manager - Glow Recipe | LinkedIn", SAM)])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Glow Recipe | LinkedIn", "https://www.linkedin.com/company/glow-recipe")])).toBeNull();
  });
  it("accepts a snippet sentence that names them, the org and the job", () => {
    const p = proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://glow.example/press", "Sam Ortiz joined Glow Recipe as brand manager in 2024. Other news.")]);
    expect(p).toEqual({ name: "Sam Ortiz", url: "https://glow.example/press", quote: "Sam Ortiz joined Glow Recipe as brand manager in 2024." });
  });
  it("rejects a sentence that only puts them near the org", () => {
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://x.example", "Sam Ortiz spoke at a Glow Recipe launch party in May.")])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://x.example", "Ortiz joined Glow Recipe as brand manager in 2024.")])).toBeNull();
  });
});

describe("POST /api/run/:id/know-name (#29)", () => {
  const SAM_LI: ExaResult = { url: "https://www.linkedin.com/in/samortiz", title: "Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", text: "Brand Manager at Glow Recipe. New York." };

  it("runs the 2 searches, adds a verified colleague to the org ring, taps them, and they make a company path", async () => {
    const net = fakeNet({ search: (q, dom) => (/Sam Ortiz/.test(q) && dom.includes("linkedin.com") ? [SAM_LI] : []) });
    const h = handle();
    const r = await knowNameRoute(h, { dId: MAYA.id, name: "Sam Ortiz" });
    expect(r.status).toBe(200);
    const body = r.body as { ok: true; person: { id: string; org: string; orgEvidence: unknown }; near: unknown; know: { closeness: number }; events: { type: string }[] };
    expect(body.ok).toBe(true);
    expect(net.queries).toEqual(['"Sam Ortiz" "Glow Recipe"', '"Sam Ortiz" "Glow Recipe"']);   // the 2nd had site: stripped for Exa
    expect(net.all.some(u => /linkedin\.com/.test(u))).toBe(false);
    const pid = body.person.id;
    expect(body.person.org).toBe("Glow Recipe");
    expect(body.person.orgEvidence).toEqual({ url: SAM_LI.url, quote: SAM_LI.title });
    expect(body.near).toEqual({ personId: pid, ring: "org" });
    expect(body.know.closeness).toBe(2);
    expect(body.events.map(e => e.type)).toEqual(["person.near"]);
    expect(h.snap.near[MAYA.id]).toContainEqual({ personId: pid, ring: "org" });
    expect(h.snap.knows[pid].closeness).toBe(2);
    const paths = findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows);
    expect(paths.map(p => [p.kind, p.nodes])).toEqual([["company", ["a", pid, MAYA.id]]]);
  });

  it("returns the failure and adds nobody when nothing proves the name", async () => {
    fakeNet({ search: () => [{ url: "https://x.example/p", title: "Party", text: "Sam Ortiz spoke at a Glow Recipe launch party." }] });
    const h = handle();
    const before = Object.keys(h.snap.people).sort();
    const r = await knowNameRoute(h, { dId: MAYA.id, name: "Sam Ortiz" });
    expect(r).toEqual({ status: 200, body: { ok: false, reason: "couldn't confirm they work at Glow Recipe" } });
    expect(Object.keys(h.snap.people).sort()).toEqual(before);
    expect(h.snap.near[MAYA.id] ?? []).toEqual([]);
    expect(h.snap.knows).toEqual({});
  });

  it("404s an unknown target and 409s while ranking", async () => {
    fakeNet({});
    expect((await knowNameRoute(handle(), { dId: "nobody", name: "Sam Ortiz" })).status).toBe(404);
    expect((await knowNameRoute(handle({ status: "ranking" }), { dId: MAYA.id, name: "Sam Ortiz" })).status).toBe(409);
  });
});
