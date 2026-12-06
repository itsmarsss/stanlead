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
    expect(p).toContain("Add at most one\n  mustHave naming that audience");
  });

  it("is unchanged without them", () => {
    const p = build({ aboutA: "Beauty creator", goal });
    expect(p).not.toMatch(/Stan Store|Who it is for|price point/);
    expect(p).toContain("constraints: none)\n\nReturn JSON:");
    expect(p.endsWith("Leave out an org rather than annotate it.")).toBe(true);
  });
});
