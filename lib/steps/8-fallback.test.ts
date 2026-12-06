import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import type { Person, Target } from "../types";
import { fallback, targetSources } from "./8-fallback";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const SRC = "https://example.com/panel";
const EDGE_URL = "https://example.com/podcast";
const d: Person = {
  id: "d", name: "Rachel Aaker", headline: "Creator Manager", org: "BYOMA", aliases: [], handles: [], urls: [SRC],
  orgEvidence: { url: SRC, quote: "Rachel Aaker, Creator Manager at BYOMA, spoke on the panel." },
};
const target: Target = { person: d, fit: 0.4, fitReason: "Runs creator deals at BYOMA", sourceUrl: SRC, sourceQuote: "Rachel Aaker, Creator Manager at BYOMA, spoke on the panel.", named: false };
const edge = {
  id: "e1", from: "d", to: "x", relation: "guest_of" as const, evidenceUrl: EDGE_URL,
  evidenceQuote: "Rachel Aaker joined Sam Okafor on the Glow Talk podcast.", evidenceVia: "page" as const,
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
    expect(prompts[0]).toContain("No recent posts, talks or launches by Rachel Aaker are known.");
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
