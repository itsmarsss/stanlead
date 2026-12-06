import { describe, expect, it } from "vitest";
import { build, schema, toDirection } from "./orbit";

const focal = { name: "Mike Arnone", headline: "Host, Freaking Cool Indies", org: "Freaking Cool Indies", aliases: [], handles: [] };
const input = (allowOrgRing: boolean) => ({ focal, allowOrgRing, url: "https://example.com/p", date: "unknown", text: "PAGE TEXT" });

describe("orbit prompt", () => {
  it("asks for whole-sentence quotes of 8+ words with the full name, never a title alone", () => {
    const p = build(input(true));
    expect(p).toContain("at least 8 words");
    expect(p).toContain("contains the\n  other person's full name");
    expect(p).toContain('honorific alone ("Dr.")');
  });

  it("allows first-person sentences only on the focal person's own page (D42)", () => {
    const p = build(input(true));
    expect(p).toContain("If the page is Mike Arnone's own post, profile or article");
    expect(p).toContain("A first-person sentence by anyone else never counts.");
  });

  it("turns team-list role lines into org entries, or nothing on the A side", () => {
    expect(build(input(true))).toContain('Return each listed person as "org"');
    const a = build(input(false));
    expect(a).not.toContain('Return each listed person as "org"');
    expect(a).toContain('never return it as "linked"');
    expect(a).toContain('Do not return any "org" entries.');
  });

  it("asks for places on every page, with a quote that names the place, not both (D39 follow-up)", () => {
    const p = build(input(true));
    expect(p).not.toContain("name both the place");
    expect(p).toContain("The quote is one sentence that names the place itself");
    expect(p).toContain("on Mike Arnone's own post, profile or site, is Mike Arnone speaking in the first person");
    expect(p).toContain("also when no\n  person qualifies");
  });

  it("keeps the page last, so the fake world's orbitKey still reads it", () => {
    expect(build(input(true))).toMatch(/\nPAGE \(https:\/\/example\.com\/p, published unknown\):\nPAGE TEXT$/);
  });

  it("asks who did a directional relation, read from the page (D43 follow-up 2)", () => {
    const p = build(input(true));
    expect(p).toContain('"direction": "focal_to_other" | "other_to_focal" | null');
    expect(p).toContain('relation "hosted", direction "other_to_focal"');
    expect(p).toContain("never from whose page it is");
    expect(toDirection("other_to_focal")).toBe("other_to_focal");
    expect(toDirection("backwards")).toBeUndefined();
    expect(schema.safeParse({ people: [{ name: "Eitan Koter", ring: "linked", relation: "hosted", quote: "q" }] }).success).toBe(true);
  });
});
