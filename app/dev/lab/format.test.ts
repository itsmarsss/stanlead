import { describe, expect, it } from "vitest";
import { RunRequest } from "@/lib/schemas";
import { parseKnows, runBody, summarize } from "./format";

describe("lab format", () => {
  it("parses known names with optional closeness", () => {
    expect(parseKnows("Arina Hemati:3\n\n  Jordan Park \nMaya Lee: 1")).toEqual([
      { name: "Arina Hemati", closeness: 3 }, { name: "Jordan Park" }, { name: "Maya Lee", closeness: 1 },
    ]);
  });

  it("builds a body the run route accepts, leaving out empty fields", () => {
    const body = runBody({ goal: " Get a brand deal with Glow Recipe ", links: "https://stan.store/kay\n", name: "", about: "", knows: "", live: false });
    expect(body).toEqual({ profile: { links: ["https://stan.store/kay"] }, goal: "Get a brand deal with Glow Recipe", mode: "auto" });
    expect(RunRequest.safeParse(body).success).toBe(true);
    const live = runBody({ goal: "Get a brand deal", links: "", name: "Kay", about: "Creator", knows: "Arina Hemati:2", live: true });
    expect(live).toMatchObject({ mode: "live", profile: { name: "Kay", about: "Creator", links: [] }, knows: [{ name: "Arina Hemati", closeness: 2 }] });
    expect(RunRequest.safeParse(live).success).toBe(true);
  });

  it("summarizes events on one line", () => {
    expect(summarize({ seq: 0, t: 0, type: "run.started", runId: "r_1", replay: true, phase: 1 })).toBe("r_1 phase 1 (replay)");
    expect(summarize({ seq: 1, t: 5, type: "stats", stats: { pagesRead: 3, edgesVerified: 2, edgesRejected: 1, people: 4, ms: 9 } }))
      .toBe("pages 3 · verified 2 · rejected 1 · people 4");
  });
});
