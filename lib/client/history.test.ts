import { describe, expect, it } from "vitest";
import { addToHistory, MAX_GOALS, offer } from "./history";

describe("input history", () => {
  it("keeps goals newest first, without case-insensitive repeats, capped", () => {
    let h = { goals: [], names: [] } as { goals: string[]; names: string[] };
    for (const g of ["a", "b", "A ", "c", "d", "e", "f"]) h = addToHistory(h, g, []);
    expect(h.goals).toEqual(["f", "e", "d", "c", "A"].slice(0, MAX_GOALS));
  });
  it("adds names newest first and ignores blanks", () => {
    const h = addToHistory({ goals: ["x"], names: ["Maya Lee"] }, " ", ["Sam Okafor", "maya lee"]);
    expect(h).toEqual({ goals: ["x"], names: ["maya lee", "Sam Okafor"] });
  });
  it("offers only what isn't already filled in", () => {
    expect(offer(["Maya Lee", "Sam Okafor", "Nina Cho"], ["sam okafor"], 2)).toEqual(["Maya Lee", "Nina Cho"]);
  });
});
