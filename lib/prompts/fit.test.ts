import { describe, expect, it } from "vitest";
import { applyOutdated, build, OUTDATED_CAP, schema } from "./fit";

describe("fit prompt: outdated sources (D47)", () => {
  it("asks for outdated on a source over 3 years old or one saying they left", () => {
    const p = build({ aboutA: "a founder", intent: "hire an agency", year: 2026, people: [] });
    expect(p).toContain("more than 3 years ago");
    expect(p).toContain("left the org");
    expect(p).toContain('"outdated"');
  });

  it("caps an outdated score at 0.5 in code and the reason names it", () => {
    const out = schema.parse({ scores: [
      { id: "claire", fit: 0.8, reason: "Brand lead at Province Apothecary", outdated: "left Province Apothecary" },
      { id: "dev", fit: 0.9, reason: "Leads influencer budgets", outdated: null },
    ] });
    expect(out.scores[0]).toMatchObject({ fit: OUTDATED_CAP, reason: "Brand lead at Province Apothecary (outdated: left Province Apothecary)" });
    expect(out.scores[1]).toMatchObject({ fit: 0.9, reason: "Leads influencer budgets" });
  });

  it("keeps a lower score and a reason that already names it", () => {
    expect(applyOutdated({ fit: 0.2, reason: "source from 2019", outdated: "source from 2019" })).toEqual({ fit: 0.2, reason: "source from 2019", outdated: "source from 2019" });
  });
});

describe("fit prompt: preferences are soft (D44 follow-up 2)", () => {
  const people = [{ id: "julie-clark", name: "Julie Clark", role: "Founder", org: "Province Apothecary", quote: "Julie Clark founded Province Apothecary.", named: false }];

  it("sends prefer as a bonus that never caps, apart from the must-haves", () => {
    const p = build({ aboutA: "Coach", intent: "Brand deal", people, mustHave: ["indie skincare brand"], prefer: ["customers include women founders and entrepreneurs"] });
    expect(p).toContain('MUST-HAVES (hard constraints): "indie skincare brand".');
    expect(p).toContain('PREFERENCES (soft signals, not requirements): "customers include women founders and entrepreneurs".');
    expect(p).toContain("scores 0.1 to 0.2 higher");
    expect(p).toContain("never lowers the score, never caps it");
    expect(p.indexOf("PREFERENCES")).toBeGreaterThan(p.indexOf("MUST-HAVES"));
  });

  it("says nothing about preferences without any", () => {
    expect(build({ aboutA: "Coach", intent: "Brand deal", people })).not.toContain("PREFERENCES");
    expect(build({ aboutA: "Coach", intent: "Brand deal", people, prefer: [] })).not.toContain("PREFERENCES");
  });
});
