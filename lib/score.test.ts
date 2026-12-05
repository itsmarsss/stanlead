import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadPhase } from "./mock/fixtures";
import { buildGraph, findPaths, makePath } from "./graph";
import {
  COMPANY_LINK, closenessStrength, edgeConfidence, finalCloseness, pickTop, publicStrength,
  ratePath, recency, scorePath, weakestLabel,
} from "./score";
import type { Edge, Know, ParsedNote, Path, Person } from "./types";

const know = (personId: string, closeness: 1 | 2 | 3): Know => ({ personId, closeness, at: 1 });
const note = (n: Partial<ParsedNote>): ParsedNote =>
  ({ closenessAdjust: 0, sharedContext: "", lastContact: "unknown", willingToAsk: true, hash: "h", ...n });

async function workedExample() {
  const ranked = (await loadPhase(2)).find(e => e.type === "path.ranked");
  if (ranked?.type !== "path.ranked") throw new Error("no path.ranked in the fixture");
  const people = ranked.people;
  const edges = ranked.paths.flatMap(p => p.edges);
  const knows = { "jordan-park@x": know("jordan-park@x", 3), "sam-okafor@x": know("sam-okafor@x", 2), "priya-shah@glow-recipe": know("priya-shah@glow-recipe", 3) };
  const fit: Record<string, number> = { "maya-lee@glow-recipe": .94, "dev-rao@topicals": .88 };
  const g = buildGraph(people, edges);
  const paths = findPaths(g, "a", Object.keys(fit), knows)
    .map(p => ratePath(p, { fit: fit[p.nodes.at(-1)!], people, knows }));
  return { ranked, people, knows, paths };
}

describe("score", () => {
  it("the worked example gives 0.86, 0.62 and 0.33", async () => {
    const { paths, ranked } = await workedExample();
    const top = pickTop(paths, 5);
    expect(top.map(p => p.nodes.slice(1).join(">"))).toEqual(ranked.paths.map(p => p.nodes.slice(1).join(">")));
    expect(top.map(p => Math.round(p.score * 100) / 100)).toEqual([0.86, 0.62, 0.33]);
    // and matches the mock fixture's exact numbers (0.857 / 0.616 / 0.329)
    top.forEach((p, i) => {
      expect(p.score).toBeCloseTo(ranked.paths[i].score, 3);
      expect(p.linkStrengths.map(s => +s.toFixed(3))).toEqual(ranked.paths[i].linkStrengths);
      expect(p.weakest.index).toBe(ranked.paths[i].weakest.index);
      expect(p.kind).toBe(ranked.paths[i].kind);
    });
  });

  it("link strengths: Jordan → Maya = 1 − (1 − 0.80)(1 − 0.56) = 0.912", () => {
    const mk = (confidence: number) => ({ confidence }) as Edge;
    expect(publicStrength([mk(.8), mk(.56)])).toBeCloseTo(.912, 6);
    expect(publicStrength([mk(.9), mk(.9), mk(.9)])).toBe(.95);
    expect(COMPANY_LINK).toBe(.35);
    expect([3, 2, 1].map(c => closenessStrength(c as 1 | 2 | 3))).toEqual([1, .7, .45]);
  });

  it("edge confidence = relation weight × recency", () => {
    const now = new Date("2026-12-05");
    expect(edgeConfidence("sponsored", "2021-09-14", now)).toBeCloseTo(.56, 6);
    expect(edgeConfidence("collaborated", "2025-06-02", now)).toBe(.8);
    expect(recency("unknown", now)).toBe(1);
    expect(recency("garbage", now)).toBe(1);
    expect(recency("2015-01-01", now)).toBe(.6);
  });

  it("final closeness applies the note's adjustment within 1..3", () => {
    expect(finalCloseness(know("x", 3), note({ closenessAdjust: 1 }))).toBe(3);
    expect(finalCloseness(know("x", 1), note({ closenessAdjust: -1 }))).toBe(1);
    expect(finalCloseness(know("x", 2), note({ closenessAdjust: 1 }))).toBe(3);
    expect(finalCloseness(know("x", 2))).toBe(2);
  });

  it("hesitation halves the score and flags unsure; dormant doesn't change it", async () => {
    const { paths, people, knows } = await workedExample();
    const p = paths.find(x => x.nodes[1] === "jordan-park@x")!;
    const ctx = { fit: .94, people, knows };
    const base = ratePath(p, ctx);
    const unsure = ratePath(p, { ...ctx, notes: { "jordan-park@x": note({ willingToAsk: false }) } });
    const dormant = ratePath(p, { ...ctx, notes: { "jordan-park@x": note({ lastContact: "years_ago" }) } });
    expect(unsure.score).toBeCloseTo(base.score / 2, 10);
    expect(unsure.flags).toEqual(["unsure"]);
    expect(dormant.score).toBe(base.score);
    expect(dormant.flags).toEqual(["dormant"]);
    expect(scorePath(.9, [.5, 1], true)).toBeCloseTo(.225, 10);
  });

  const fake = (id: string, D: string, B: string | null, score: number, linkStrengths: number[]): Path => ({
    id, kind: B ? "direct" : "known", nodes: B ? ["a", B, D] : ["a", D], edges: [], fit: 1,
    linkStrengths, score, weakest: { index: 0, label: "" }, flags: [], why: "",
  });

  it("pickTop: at most 2 per D and 2 per B", () => {
    const top = pickTop([
      fake("1", "d1", "b1", .9, [1]), fake("2", "d1", "b2", .8, [1]), fake("3", "d1", "b3", .7, [1]),
      fake("4", "d2", "b1", .6, [1]), fake("5", "d3", "b1", .5, [1]), fake("6", "d3", null, .4, [1]),
    ]);
    expect(top.map(p => p.id)).toEqual(["1", "2", "4", "6"]);
  });

  it("pickTop: ties broken by the sum of link strengths, then fewer nodes", () => {
    const top = pickTop([
      fake("weak", "d1", "b1", .5, [.5, .5]), fake("strong", "d2", "b2", .5, [.5, 1]),
      fake("long", "d3", "b3", .5, [1, .5]), fake("short", "d4", null, .5, [1.5]),
    ]);
    expect(top.map(p => p.id)).toEqual(["short", "strong", "long", "weak"]);
  });

  it("weakest-link labels (05 § Step 6)", async () => {
    const { paths, people, knows } = await workedExample();
    const label = (b: string) => paths.find(p => p.nodes[1] === b)!.weakest.label;
    expect(label("jordan-park@x")).toBe("Jordan → Maya: collaborated (creatorweek.example)");
    expect(label("sam-okafor@x")).toBe("You → Sam: you know them a bit");
    expect(label("priya-shah@glow-recipe")).toBe("Priya works at Glow Recipe");
    const g = buildGraph(people, []);
    const known = ratePath(makePath(g, "known", ["a", "maya-lee@glow-recipe"]),
      { fit: .94, people, knows: { "maya-lee@glow-recipe": know("maya-lee@glow-recipe", 3) } });
    expect(known.weakest).toEqual({ index: 0, label: "You → Maya: you know them well" });
    expect(weakestLabel(known, people, {})).toBe("You → Maya: you know them a bit");
  });

  it("is pure: imports only types", () => {
    const src = readFileSync(new URL("./score.ts", import.meta.url), "utf8");
    const imports = [...src.matchAll(/^import (type )?.* from "(.+)";$/gm)].map(m => [m[1], m[2]]);
    expect(imports).toEqual([["type ", "./types"]]);
  });
});
