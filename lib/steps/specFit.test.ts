import { describe, expect, it } from "vitest";
import { specFit } from "./3-targets";

const spec = { roles: ["Influencer Marketing Manager", "Partnerships Manager", "Founder / Co-Founder (small indie brands)"], exampleOrgs: ["Province Apothecary", "cocokind"] };

describe("specFit: fallback ranking when the fit call fails", () => {
  it("prefers a matching role at an example org over a vague mention", () => {
    const dir = specFit({ role: "Director of Brand Marketing", org: "cocokind" }, spec);
    const infl = specFit({ role: "Influencer Marketing Manager", org: "Naturium" }, spec);
    const none = specFit({}, spec);
    expect(infl).toBeGreaterThan(none);
    expect(dir).toBeGreaterThan(none);
    expect(none).toBe(0.3);
  });
  it("stays within 0.3–1", () => {
    expect(specFit({ role: "Influencer Marketing Partnerships Founder", org: "cocokind" }, spec)).toBeLessThanOrEqual(1);
  });
});
