import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, resetNet, stubKeys } from "../testing/fakeNet";
import type { Person, Target } from "../types";
import { NO_SOURCES_NOTE, earnTarget, fallback, findSteps, lateRefit, targetSources } from "./8-fallback";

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

describe("step 8 re-checks a target whose hooks arrive only now (D47 follow-up)", () => {
  // Live round 5, b1: rank finished in 1 ms with no hooks known; hooks came at 65.7 s, inside step 8.
  const POST = "https://rachel.example/news";
  const e: Person = { id: "e", name: "Eve Lin", headline: "Founder", org: "Pixel Co", aliases: [], handles: [], urls: [] };
  const other: Target = { ...target, person: e, fit: 0.55, fitReason: "Builds SaaS sites", sourceUrl: "https://pixel.example/team", sourceQuote: "Eve Lin, Founder of Pixel Co, builds sites." };
  const LEFT = "I left BYOMA last month to start my own studio, and I no longer run creator deals anywhere.";

  function world(stillFits: boolean) {
    const log = fakeNet({
      search: q => (q.includes("Rachel Aaron") ? [{ url: POST, title: "Rachel Aaron news" }] : []),
      pages: { [POST]: htmlPage("Rachel Aaron news", [`Rachel Aaron, formerly Creator Manager at BYOMA, posted an update. ${LEFT}`], [], "2026-11-20") },
      llm: p => {
        if (p.startsWith("From these pages")) return { hooks: [{ hook: "Left BYOMA last month to start her own studio", quote: LEFT, url: POST, date: "2026-11-20" }] };
        if (p.startsWith("Re-check targets")) return { checks: [stillFits
          ? { id: "d", stillFits: true, reason: "nothing contradicts the fit", kind: null, hookUrl: null }
          : { id: "d", stillFits: false, reason: "left BYOMA last month", kind: "left_org", hookUrl: POST }] };
        return { steps: [{ action: "Comment on Eve's team page", where: "pixel.example", url: other.sourceUrl, why: "She still decides" }] };
      },
    });
    const { ctx } = makeTestCtx({
      people: { a: { id: "a", name: "Ana Ruiz", aliases: [], handles: [], urls: [] }, d, e },
      targets: [{ ...target }, { ...other }], hooks: {}, spec: { namedTargets: [], roles: [], orgTypes: [], exampleOrgs: [], queries: [], mustHave: ["runs creator deals"], why: "" },
    }, { step: "fallback" });
    return { ctx, log };
  }

  it("marks the target stale from hooks gathered in step 8 and plans for one that still fits", async () => {
    const { ctx, log } = world(false);
    expect(ctx.snap.hooks.d).toBeUndefined();
    await fallback.run(ctx);
    expect(ctx.snap.hooks.d).toHaveLength(1);
    const refits = log.llm.filter(c => c.prompt.startsWith("Re-check targets"));
    expect(refits).toHaveLength(1);
    expect(refits[0].model).toBe("test/fast");
    expect(refits[0].prompt).toContain('"runs creator deals"');
    expect(ctx.snap.targets[0].stale).toEqual({ reason: "left BYOMA last month", kind: "left_org", hookUrl: POST });
    expect(ctx.snap.fallback?.dId).toBe("e");
    expect(ctx.snap.fallback?.note).toBeUndefined();
  });

  it("keeps the target when the late refit says it still fits", async () => {
    const { ctx } = world(true);
    await fallback.run(ctx);
    expect(ctx.snap.targets[0].stale).toBeUndefined();
    expect(ctx.snap.fallback?.dId).toBe("d");
  });

  it("remembers a verdict per run", async () => {
    const { ctx, log } = world(false);
    ctx.snap.hooks.d = [{ hook: "Left BYOMA last month", url: POST, date: "2026-11-20" }];
    const t = ctx.snap.targets[0];
    expect(await lateRefit(ctx, t)).toBe(true);
    delete t.stale;
    expect(await lateRefit(ctx, t)).toBe(true);
    expect(log.llm.filter(c => c.prompt.startsWith("Re-check targets"))).toHaveLength(1);
  });

  it("changes nothing when the call fails", async () => {
    const { ctx } = world(false);
    fakeNet({ llm: () => undefined });
    ctx.snap.hooks.d = [{ hook: "Left BYOMA last month", url: POST, date: "2026-11-20" }];
    expect(await lateRefit(ctx, ctx.snap.targets[0])).toBe(false);
    expect(ctx.snap.targets[0].stale).toBeUndefined();
  });

  it("asks nothing for a target already marked stale or without hooks", async () => {
    const { ctx, log } = world(false);
    ctx.snap.targets[0].stale = { reason: "already known", kind: "other", hookUrl: POST };
    ctx.snap.hooks.e = [];
    await fallback.run(ctx);
    expect(log.llm.filter(c => c.prompt.startsWith("Re-check targets"))).toHaveLength(0);
    expect(ctx.snap.fallback?.dId).toBe("e");
  });
});

import { targetSteps } from "./8-fallback";
describe("targetSteps (never an empty plan with sources; live Dec 6, MrBeast casting)", () => {
  it("writes one sourced step per item, naming the target, nothing invented", () => {
    const items = [{ url: "https://www.linkedin.com/posts/rachel-mills_big-mikes-cabin", text: "I'm producing a movie called Big Mike's Cabin with co-writers and co-stars, Rebecca Holopter and Verity Butler." }];
    const steps = targetSteps("Rachel Mills", items);
    expect(steps).toHaveLength(1);
    expect(steps[0].url).toBe(items[0].url);
    expect(steps[0].action).toContain("Rachel's post");
    expect(steps[0].action).toContain("Big Mike");
  });
});
