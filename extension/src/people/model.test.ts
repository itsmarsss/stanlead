import { describe, expect, it } from "vitest";
import { filterNetwork, initials, isLead, parseTags, photoOf, receiptUrl, roleLine, sortLeads, sourceOf, stats, type CrmPerson } from "./model";

const P = (o: Partial<CrmPerson> & { name: string }): CrmPerson => ({
  personKey: o.name.toLowerCase().replace(/\s+/g, "-"), wantToMeet: false, tags: [], source: "save", urls: [], handles: [],
  firstSeen: 1, lastSeen: 1, evidence: [], nudges: [], ...o,
});

describe("People model", () => {
  it("leads: want to meet, or suggested and not yet known; suggested first, then newest", () => {
    const a = P({ name: "Ada One", wantToMeet: true, lastSeen: 5 });
    const b = P({ name: "Bo Two", suggested: true, lastSeen: 1 });
    const c = P({ name: "Cy Three", suggested: true, closeness: 2 });
    const d = P({ name: "Di Four" });
    expect([a, b, c, d].filter(isLead).map(p => p.name)).toEqual(["Ada One", "Bo Two"]);
    expect(sortLeads([a, b]).map(p => p.name)).toEqual(["Bo Two", "Ada One"]);
  });

  it("filterNetwork: every word anywhere, accents ignored, then closeness", () => {
    const ps = [
      P({ name: "Zoë Example", org: "Acme", tags: ["investor"], closeness: 3 }),
      P({ name: "Sam Sample", headline: "PM at Widgets", note: "met at a meetup" }),
    ];
    expect(filterNetwork(ps, "zoe acme").map(p => p.name)).toEqual(["Zoë Example"]);
    expect(filterNetwork(ps, "meetup").map(p => p.name)).toEqual(["Sam Sample"]);
    expect(filterNetwork(ps, "", "none").map(p => p.name)).toEqual(["Sam Sample"]);
    expect(filterNetwork(ps, "", "3").map(p => p.name)).toEqual(["Zoë Example"]);
    expect(filterNetwork(ps, "investor", "2")).toEqual([]);
  });

  it("parseTags trims and dedupes", () => {
    expect(parseTags(" a, B ,b,, c ")).toEqual(["a", "B", "c"]);
  });

  it("initials, role line", () => {
    expect(initials("ada  lovelace king")).toBe("AL");
    expect(initials("  ")).toBe("?");
    expect(roleLine(P({ name: "x", headline: "PM at Acme", org: "Acme" }))).toBe("PM at Acme");
    expect(roleLine(P({ name: "x", headline: "PM", org: "Acme" }))).toBe("PM · Acme");
  });

  it("photo: either field, http(s) only", () => {
    expect(photoOf(P({ name: "x", photo: "https://img.example.com/a.jpg" }))).toBe("https://img.example.com/a.jpg");
    expect(photoOf(P({ name: "x", photo_url: "https://img.example.com/b.jpg" }))).toBe("https://img.example.com/b.jpg");
    expect(photoOf(P({ name: "x", photo: "javascript:alert(1)" }))).toBeUndefined();
    expect(photoOf(P({ name: "x" }))).toBeUndefined();
  });

  it("source: the first http(s) url", () => {
    expect(sourceOf(P({ name: "x", urls: ["handle:abc", "https://example.com/p"] }))).toBe("https://example.com/p");
  });

  it("receipt links scroll to the quote", () => {
    expect(receiptUrl("https://example.com/a#top", "Leads casting - for the main channel.")).toBe("https://example.com/a#:~:text=Leads%20casting%20%2D%20for%20the%20main%20channel");
  });

  it("stats include LinkedIn counts only when there are some", () => {
    const ps = [P({ name: "a", closeness: 1 }), P({ name: "b" })];
    expect(stats(ps, null)).toEqual(["2 people", "1 you know"]);
    expect(stats(ps, { people: { 1: 12, 2: 40, 3: 0 }, links: 3 })).toEqual(["2 people", "1 you know", "LinkedIn: 12 connections, 40 one step away"]);
  });
});
