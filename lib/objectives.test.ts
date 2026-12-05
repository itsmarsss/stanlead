import { describe, expect, it } from "vitest";
import { asideObjective, hooksObjective, knowNameObjective, leadObjective, orbitObjective, targetsObjective } from "./objectives";

const spec = { namedTargets: [], roles: ["Creator Partnerships Manager"], orgTypes: [], exampleOrgs: ["Glow Recipe", "Topicals"], queries: [], mustHave: [], why: "" };
const maya = { name: "Maya Lee", org: "Glow Recipe" };

describe("Exa objectives", () => {
  it("name the goal, the people and what to pull, within Exa's 4096-char limit", () => {
    const all = [
      targetsObjective(spec, "get a skincare brand deal"), orbitObjective(maya), leadObjective(maya, "Creator Week 2025 panel"),
      asideObjective({ name: "Kay Brooks", handles: ["@kaybeauty"] }), hooksObjective(maya), knowNameObjective("Sam Ortiz", "Glow Recipe"),
    ];
    for (const o of all) expect(o.length).toBeLessThan(4096);
    expect(all[0]).toContain("get a skincare brand deal");
    expect(all[0]).toContain("Creator Partnerships Manager");
    expect(all[1]).toContain("Maya Lee (Glow Recipe)");
    expect(all[2]).toContain("Creator Week 2025 panel");
    expect(all[3]).toContain("@kaybeauty");
    expect(all[5]).toContain("Sam Ortiz works at Glow Recipe");
  });
  it("cope with a target without an org", () => {
    expect(orbitObjective({ name: "Ali Abdaal" })).toContain("connected to Ali Abdaal:");
  });
});
