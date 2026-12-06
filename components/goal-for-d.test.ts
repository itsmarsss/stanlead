import { describe, expect, it } from "vitest";
import { goalForD } from "./PathCardView";

describe("goalForD: A's goal, said to D", () => {
  it("drops the line when meeting D is the goal", () => {
    expect(goalForD("get an introduction to John Hu, the CEO of Stan", "Kenny", "John Hu")).toBeNull();
    expect(goalForD("Meet Maya Chen.", "Kay", "Maya Chen")).toBeNull();
  });
  it("a verb goal reads as what A hopes to do; a noun goal stays 'about …'", () => {
    expect(goalForD("Get an internship at Shopify.", "Kenny", "Paul Nuschke")).toEqual({ lead: "Kenny is hoping to ", goal: "get an internship at Shopify" });
    expect(goalForD("Skincare brand deals", "Kay", "Maya Chen")).toEqual({ lead: "about ", goal: "skincare brand deals" });
  });
});
