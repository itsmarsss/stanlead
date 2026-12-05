// The orbit-fixtures harness on the hand-written smoke pages, with recorded-shape fake model
// replies: a true link, a link the page doesn't support and a co-mention that isn't a link.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNet, orbitKey, resetNet, stubKeys } from "../lib/testing/fakeNet";
import { loadFixtures, runAll } from "./orbitFixtures";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const REPLIES: Record<string, object[]> = {
  "https://creatorweek.example/2025/panels": [
    { name: "Jordan Park", handle: null, role: null, org: null, ring: "linked", relation: "collaborated", quote: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park, moderated by Ana Cruz." },
    { name: "Rob Stein", handle: null, role: null, org: null, ring: "linked", relation: "worked_with", quote: "Rob Stein and Maya Lee co-led the trust panel." },
  ],
  "https://glowrecipe.example/team": [
    { name: "Priya Shah", handle: null, role: "Brand Marketing Lead", org: "Glow Recipe", ring: "org", relation: "other", quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023 after six years in beauty retail." },
    { name: "Chris Tan", handle: null, role: "Social Lead", org: "Glow Recipe", ring: "org", relation: "other", quote: "Chris Tan, Social Lead at Glow Recipe, runs the brand's TikTok and creator seeding." },
  ],
};

describe("orbit fixtures harness", () => {
  it("counts accepted, false and missed links through the real checks", async () => {
    fakeNet({ llm: p => ({ people: REPLIES[orbitKey(p)?.url ?? ""] ?? [] }) });
    const s = await runAll(loadFixtures());
    expect(s.falseAccepts).toBe(0);                  // Rob Stein's quote isn't on the page
    expect(s.rows[0].accepted.map(a => a.name)).toEqual(["Jordan Park"]);
    expect(s.rows[0].missed).toEqual(["Ana Cruz"]);
    expect(s.rows[0].rejected).toBe(1);
    expect(s.rows[1].accepted).toEqual([{ name: "Priya Shah", ring: "org" }, { name: "Chris Tan", ring: "org" }]);
    expect(s.recall).toBe(0.75);
    expect(s.precision).toBe(1);
  });
});
