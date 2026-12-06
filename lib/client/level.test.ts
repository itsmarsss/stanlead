import { describe, expect, it } from "vitest";
import { closenessOfLevel, LEVEL_LABEL, levelOf } from "./labels";
import { KnowBody } from "../schemas";

describe("how well you know them: 0-5", () => {
  it("runs from Strangers to Close friends", () => {
    expect(LEVEL_LABEL[0]).toBe("Strangers");
    expect(LEVEL_LABEL[5]).toBe("Close friends");
  });

  it("maps onto the 1-3 closeness the scoring uses", () => {
    expect([1, 2, 3, 4, 5].map(l => closenessOfLevel(l as 1))).toEqual([1, 1, 2, 3, 3]);
  });

  it("shows a tap's picked level, or one from its closeness for older taps", () => {
    expect(levelOf({ closeness: 3, level: 4 })).toBe(4);
    expect(levelOf({ closeness: 3 })).toBe(5);
    expect(levelOf({ closeness: 2 })).toBe(3);
  });

  it("the know body takes the level as an optional, additive field", () => {
    expect(KnowBody.safeParse({ personId: "p", closeness: 3, level: 5 }).success).toBe(true);
    expect(KnowBody.safeParse({ personId: "p", closeness: 3 }).success).toBe(true);
    expect(KnowBody.safeParse({ personId: "p", closeness: 3, level: 0 }).success).toBe(false);
  });
});
