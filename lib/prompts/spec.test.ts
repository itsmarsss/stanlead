import { describe, expect, it } from "vitest";
import { build } from "./spec";

const goal = { intent: "Land a paid skincare brand deal", domain: "creator brand deals", constraints: [] };

describe("spec prompt", () => {
  it("includes what A sells and for whom when the Stan Store gave them (D43)", () => {
    const p = build({
      aboutA: "Beauty creator", goal, audience: "people with oily, acne-prone skin",
      offers: [{ title: "Oily Skin Routine Course", kind: "course", price: "$49" }, { title: "1:1 Routine Call", kind: "coaching", price: "$35" }],
    });
    expect(p).toContain("What they sell (their Stan Store): Oily Skin Routine Course (course, $49); 1:1 Routine Call (coaching, $35)\n");
    expect(p).toContain("Who it is for: people with oily, acne-prone skin\n");
    expect(p).toContain("brands\n  whose customers match that audience and price point");
    expect(p).not.toContain("Add at most one");
    expect(p).toContain('That audience\n  match goes in "prefer"');
    expect(p).toContain("NEVER in\n  mustHave");
    expect(p).toContain('"prefer": [0-3 short soft signals');
  });

  it("never asks for the user's own audience as a must-have (D44 follow-up 2)", () => {
    for (const p of [build({ aboutA: "Coach", goal }), build({ aboutA: "Coach", goal, audience: "Founders ready to step into more visibility" })]) {
      expect(p).toContain("Never the user's\n               own audience, customers or clients.");
    }
  });

  it("is unchanged without them", () => {
    const p = build({ aboutA: "Beauty creator", goal });
    expect(p).not.toMatch(/Stan Store|Who it is for|price point|"prefer"/);
    expect(p).toContain("constraints: none)\n\nReturn JSON:");
    expect(p.endsWith("Leave out an org rather than annotate it.")).toBe(true);
  });
});
