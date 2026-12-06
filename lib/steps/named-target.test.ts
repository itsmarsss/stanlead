// A target the goal names is the goal (live, Dec 6: "an intro to John Hu, the CEO of Stan").
import { describe, expect, it } from "vitest";
import type { Path } from "../types";
import { NAMED_FIT, namedFloor } from "./3-targets";
import { withNamed } from "./6-rank";
import { fitPrompt } from "../prompts/fit";

const path = (id: string, nodes: string[], score: number) => ({ id, nodes, score, kind: "intro" }) as unknown as Path;

describe("named targets", () => {
  it("floor a named person's fit, unless a must-have or an outdated source capped it", () => {
    expect(namedFloor({ fit: 0.3, reason: "the target himself" })).toEqual({ fit: NAMED_FIT, reason: "the target himself" });
    expect(namedFloor({ fit: 0.95, reason: "CEO" }).fit).toBe(0.95);
    expect(namedFloor({ fit: 0.25, reason: "x (fails: based in Canada)" }).fit).toBe(0.25);
    expect(namedFloor({ fit: 0.5, reason: "x (outdated: source from 2019)" }).fit).toBe(0.5);
  });
  it("the fit prompt says a named person is the goal itself", () => {
    expect(fitPrompt.build({ aboutA: "a", intent: "g", people: [] })).toMatch(/"named": true is the one the goal asks for by name/);
  });
  it("a named target's best path leads when the per-introducer limit cut it", () => {
    const top = [path("p1", ["a", "ricky", "sean"], 0.21), path("p2", ["a", "ricky", "jon"], 0.19)];
    const rated = [...top, path("p3", ["a", "ricky", "john"], 0.12), path("p4", ["a", "x", "john"], 0.05)];
    expect(withNamed(top, rated, ["john"]).map(p => p.id)).toEqual(["p3", "p1", "p2"]);
    expect(withNamed(top, rated, ["sean"])).toBe(top);
    expect(withNamed(top, rated, [])).toBe(top);
  });
});
