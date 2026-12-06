import { describe, expect, it } from "vitest";
import { aboutFocal } from "./extract";

const page = (text: string, url = "https://example.com/a") => ({ url, title: "", text });

describe("aboutFocal: is this page about our person, not a namesake?", () => {
  const bill = { org: "Consonant", handles: [] };
  it("passes a page that names the org", () => {
    expect(aboutFocal(bill, page("Bill Baker, founder of Consonant natural skin care, says…"))).toBe(true);
  });
  it("skips a namesake's page (the first live run's brewer)", () => {
    expect(aboutFocal(bill, page("It was early 2016 when I was approached by Bill Baker and Jeff Jennewein to open a brewery."))).toBe(false);
  });
  it("matches multi-word orgs as a phrase or squashed in a domain", () => {
    const julie = { org: "Province Apothecary", handles: [] };
    expect(aboutFocal(julie, page("Julie Clark of Province Apothecary"))).toBe(true);
    expect(aboutFocal(julie, page("Julie Clark interview", "https://provinceapothecary.com/blogs/news"))).toBe(true);
    expect(aboutFocal(julie, page("Julie Clark, a province official"))).toBe(false);
  });
  it("accepts a handle instead of the org", () => {
    expect(aboutFocal({ org: "Glow Recipe", handles: ["@mayalee"] }, page("Collab with @mayalee this week"))).toBe(true);
  });
  it("passes everything when there's nothing to tell namesakes apart", () => {
    expect(aboutFocal({ handles: [] }, page("anything"))).toBe(true);
  });
});
