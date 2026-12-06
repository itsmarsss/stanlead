import { describe, expect, it } from "vitest";
import { loadCard } from "./mock/fixtures";
import { ogSummary } from "./og";
import type { PublicCard } from "./types";

const TO_B = "Hey Jordan, could you introduce me to Maya?";

describe("ogSummary", () => {
  it("chains A → B → D with the rung, the org and who vouched", async () => {
    const s = ogSummary(await loadCard());
    expect(s.chain).toEqual(["Kay Brooks", "Jordan Park", "Maya Lee"]);
    expect(s.rungLabel).toBe("Vouched");
    expect(s.org).toBe("Glow Recipe");
    expect(s.vouchedBy).toBe("Jordan Park");
    expect(s.title).toBe("Kay Brooks would like to talk with Maya Lee · StanLead");
    expect(s.description).toContain("through Jordan Park");
    expect(s.description).toContain("Vouched by Jordan Park.");
  });

  it("says nothing about a vouch for Advice only, Not now or no vouch", async () => {
    const card = await loadCard();
    for (const vouch of [undefined, { level: "advice" as const, hasAudio: false, at: 1 }, { level: "not_now" as const, hasAudio: false, at: 1 }]) {
      const s = ogSummary({ ...card, rung: "confirmed", vouch });
      expect(s.vouchedBy).toBeUndefined();
      expect(s.description).not.toContain("Vouched");
      expect(s.rungLabel).toBe("Confirmed");
    }
  });

  it("a two-person path (known / company) has no B", async () => {
    const card = await loadCard();
    const path = { ...card.path, kind: "known" as const, nodes: ["a", "maya-lee@glow-recipe"] };
    const s = ogSummary({ ...card, path });
    expect(s.chain).toEqual(["Kay Brooks", "Maya Lee"]);
    expect(s.vouchedBy).toBeUndefined();
    expect(s.description).not.toContain("through");
  });

  it("is the same for the bridge view and never carries toB", async () => {
    const card = await loadCard();
    const bridge: PublicCard = { ...card, toB: TO_B, bridge: true };
    expect(ogSummary(bridge)).toEqual(ogSummary(card));
    expect(JSON.stringify(ogSummary(bridge))).not.toContain(TO_B);
  });
});
