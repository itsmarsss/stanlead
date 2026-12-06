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
