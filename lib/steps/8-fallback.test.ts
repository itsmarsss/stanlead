import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import type { Person, Target } from "../types";
import { NO_SOURCES_NOTE, earnTarget, fallback, findSteps, targetSources } from "./8-fallback";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const SRC = "https://example.com/panel";
const EDGE_URL = "https://example.com/podcast";
const d: Person = {
  id: "d", name: "Rachel Aaron", headline: "Creator Manager", org: "BYOMA", aliases: [], handles: [], urls: [SRC],
  orgEvidence: { url: SRC, quote: "Rachel Aaron, Creator Manager at BYOMA, spoke on the panel." },
};
const target: Target = { person: d, fit: 0.4, fitReason: "Runs creator deals at BYOMA", sourceUrl: SRC, sourceQuote: "Rachel Aaron, Creator Manager at BYOMA, spoke on the panel.", named: false };
const edge = {
  id: "e1", from: "d", to: "x", relation: "guest_of" as const, evidenceUrl: EDGE_URL,
  evidenceQuote: "Rachel Aaron joined Sam Okafor on the Glow Talk podcast.", evidenceVia: "page" as const,
  pageDate: "2026-09-01", confidence: 0.6, foundVia: [],
};

function setup() {
  const prompts: string[] = [];
  fakeNet({
    llm: (p: string) => {
      prompts.push(p);
      return { steps: [
        { action: "Comment on the panel recap", where: "the panel page", url: SRC, why: "Shows you follow their work" },
        { action: "Share the episode with a takeaway", where: "the podcast", url: EDGE_URL, why: "Builds on it" },
        { action: "Email the team", where: "a made-up page", url: "https://made-up.example/team", why: "Not a source" },
      ] };
    },
  });
  const { ctx, events } = makeTestCtx({ people: { a: { id: "a", name: "Ana Ruiz", aliases: [], handles: [], urls: [] }, d, x: { id: "x", name: "Sam Okafor", aliases: [], handles: [], urls: [] } }, targets: [target], edges: [edge], hooks: { d: [] } }, { step: "fallback" });
  return { ctx, events, prompts };
}

describe("step 8 with no hooks known", () => {
  it("still plans from the target's checked sources, dropping steps that cite anything else", async () => {
    const { ctx, events, prompts } = setup();
    await fallback.run(ctx);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("No recent posts, talks or launches by Rachel Aaron are known.");
    expect(prompts[0]).toContain(SRC);
    expect(prompts[0]).toContain(EDGE_URL);
    expect(ctx.snap.fallback?.dId).toBe("d");
    expect(ctx.snap.fallback?.steps.map(s => s.url)).toEqual([SRC, EDGE_URL]);
    expect(events.some(e => e.type === "fallback.ready")).toBe(true);
  });

  it("gives steps: [] without a model call when there is nothing checked to plan from", async () => {
    const { ctx, prompts } = setup();
    ctx.snap.targets = [{ ...target, sourceUrl: "", sourceQuote: "" }];
    ctx.snap.people.d = { ...d, orgEvidence: undefined };
    ctx.snap.edges = [];
    await fallback.run(ctx);
    expect(prompts).toHaveLength(0);
    expect(ctx.snap.fallback).toEqual({ dId: "d", steps: [] });
  });

  it("collects sources once per url and never from edges with the user", () => {
    const { ctx } = setup();
    ctx.snap.edges.push({ ...edge, id: "e2", from: "a", to: "d", evidenceUrl: "https://example.com/a-side" });
    expect(targetSources(ctx.snap, "d").map(s => s.url)).toEqual([SRC, EDGE_URL]);
  });
});

describe("step 8 with no target at all (D41 follow-up)", () => {
  const LIST = "https://clutch.example/web-agencies/toronto";
  const POST = "https://blog.example/choosing-an-agency";
  const spec = { namedTargets: [], roles: ["Agency Founder"], orgTypes: ["web design agency"], exampleOrgs: ["Pixel Union"], queries: [], mustHave: ["works with B2B SaaS"], why: "", ties: ["case study OR client"] };
  function bare(reply: unknown) {
    const prompts: string[] = [];
    fakeNet({ llm: (p: string) => { prompts.push(p); return reply; } });
    const { ctx, events } = makeTestCtx({
      people: { a: { id: "a", name: "Marcus Chen", aliases: [], handles: [], urls: [] } }, targets: [], spec,
      searchSources: [{ url: LIST, quote: "Top Web Design Agencies in Toronto" }, { url: POST, quote: "How to choose a web agency", date: "2026-10-02" }],
    }, { step: "fallback" });
    return { ctx, events, prompts };
  }

  it("plans how to find who can say yes from the spec and the pages read, keeping only steps that cite them", async () => {
    const { ctx, prompts } = bare({ steps: [
      { action: "Shortlist three agencies on the Toronto list that show SaaS case studies", where: "the Clutch list", url: LIST, why: "Their founders decide" },
      { action: "Email a made-up founder", where: "nowhere", url: "https://made-up.example", why: "Invented" },
    ] });
    await fallback.run(ctx);
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("couldn't name one person who can say yes");
    expect(prompts[0]).toContain("Agency Founder");
    expect(prompts[0]).toContain("Pixel Union");
    expect(prompts[0]).toContain("case study OR client");
    expect(prompts[0]).toContain(LIST);
    expect(ctx.snap.fallback).toEqual({ dId: "", steps: [{ action: "Shortlist three agencies on the Toronto list that show SaaS case studies", where: "the Clutch list", url: LIST, why: "Their founders decide" }] });
    expect(targetSources(ctx.snap, "").map(s => s.url)).toEqual([LIST, POST]);
  });

  it("still gives steps from the pages read when the model gives nothing usable", async () => {
    const { ctx } = bare(undefined);
    await fallback.run(ctx);
    expect(ctx.snap.fallback?.steps).toEqual(findSteps(ctx.snap.searchSources!, "Agency Founder"));
    expect(ctx.snap.fallback?.steps.map(s => s.url)).toEqual([LIST, POST]);
    expect(ctx.snap.fallback?.steps[0].action).toBe('Open "Top Web Design Agencies in Toronto" and find who the Agency Founder is there');
  });

  it("says so in one sentence when there are no sources at all", async () => {
    const { ctx, prompts } = bare({ steps: [] });
    ctx.snap.searchSources = [];
    await fallback.run(ctx);
    expect(prompts).toHaveLength(0);
    expect(ctx.snap.fallback).toEqual({ dId: "", steps: [], note: NO_SOURCES_NOTE });
  });
});

describe("step 8 passes over a stale target (D47)", () => {
  const STALE = { reason: "stopped working with SaaS companies", kind: "stopped_segment" as const, hookUrl: SRC };
  const e: Person = { id: "e", name: "Eve Lin", headline: "Founder", org: "Pixel Co", aliases: [], handles: [], urls: [] };
  const other: Target = { ...target, person: e, fit: 0.55, fitReason: "Builds SaaS sites" };

  it("picks the best target that still fits, even over the focused one", () => {
    const people = { d, e };
    expect(earnTarget({ people, targets: [{ ...target, stale: STALE }, other] })).toBe("e");
    expect(earnTarget({ people, focusD: "d", targets: [{ ...target, stale: STALE }, other] })).toBe("e");
    expect(earnTarget({ people, focusD: "e", targets: [target, other] })).toBe("e");
    expect(earnTarget({ people, targets: [target, other] })).toBe("d");
  });

  it("plans for the stale target only when there is no other, and says the fit may not hold", async () => {
    const { ctx, prompts } = setup();
    ctx.snap.targets = [{ ...target, stale: STALE }];
    await fallback.run(ctx);
    expect(ctx.snap.fallback?.dId).toBe("d");
    expect(prompts[0]).toContain("may no longer fit: stopped working with SaaS companies");
    expect(ctx.snap.fallback?.note).toBe("Rachel Aaron may no longer fit: stopped working with SaaS companies.");
  });

  it("plans for the other target when one still fits", async () => {
    const { ctx, prompts } = setup();
    ctx.snap.people.e = e;
    ctx.snap.hooks.e = [{ hook: "Launched a SaaS site for Acme", url: "https://pixel.example/acme", date: "2026-11-01" }];
    ctx.snap.targets = [{ ...target, stale: STALE }, other];
    await fallback.run(ctx);
    expect(ctx.snap.fallback?.dId).toBe("e");
    expect(ctx.snap.fallback?.note).toBeUndefined();
    expect(prompts[0]).toContain("Eve Lin");
  });
});
