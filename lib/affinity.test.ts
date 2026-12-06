import { describe, expect, it } from "vitest";
import { AFFINITY, affinity, affinityNote, footprintOf, leadDomain, pagesByDomain, rankLeads, type AFootprint } from "./affinity";
import type { RunSnapshot } from "./types";

const fp = (x: Partial<AFootprint> = {}): AFootprint => ({
  names: [], handles: [], orgs: [], schools: [], locations: [], platforms: [], topics: [], ...x,
});
const none = new Map<string, number>();

describe("affinity (each weight from the one table)", () => {
  it("scores each kind of closeness to A's world", () => {
    expect(affinity({ q: '"Jordan Park" collab', lead: "collab" }, fp({ names: ["Jordan Park"] }), none).score).toBe(AFFINITY.footprint);
    expect(affinity({ q: "@jordanpark live", lead: "live" }, fp({ handles: ["@jordanpark"] }), none).score).toBe(AFFINITY.footprint);
    expect(affinity({ q: "Glow Recipe Inc creator summit", lead: "" }, fp({ orgs: ["Glow Recipe"] }), none).score).toBe(AFFINITY.org);
    expect(affinity({ q: "UBC alumni panel", lead: "" }, fp({ schools: ["UBC"] }), none).score).toBe(AFFINITY.place);
    expect(affinity({ q: "Creator Week Toronto", lead: "" }, fp({ locations: ["Toronto"] }), none).score).toBe(AFFINITY.place);
    expect(affinity({ q: "Maya Lee YouTube collab", lead: "" }, fp({ platforms: ["YouTube"] }), none).score).toBe(AFFINITY.platform);
    expect(affinity({ q: "site:youtube.com Maya Lee", lead: "", domain: "youtube.com" }, fp({ platforms: ["YouTube"] }), none).score).toBe(AFFINITY.platform);
    expect(affinity({ q: "oily skin routine", lead: "" }, fp({ topics: ["oily skin"] }), none).score).toBeCloseTo(AFFINITY.topicMax * (2 / 3), 2);
    expect(affinity({ q: "x", lead: "", domain: "a.example" }, fp(), new Map([["a.example", 2]])).score).toBe(2 * AFFINITY.domainPage);
  });

  it("counts a city only as a whole word, and each kind once", () => {
    expect(affinity({ q: "Torontonian food", lead: "" }, fp({ locations: ["Toronto"] }), none).score).toBe(0);
    expect(affinity({ q: "Toronto Toronto Vancouver", lead: "" }, fp({ locations: ["Toronto", "Vancouver"] }), none).score).toBe(AFFINITY.place);
  });
});

describe("rankLeads", () => {
  it("runs the lead closest to A's world first; ties keep the model's order", () => {
    const leads = [
      { q: '"Glow Recipe" creator summit workshop', lead: "Glow Recipe creator summit workshop", domain: "linkedin.com" },
      { q: "Creator Week 2025 panel speakers", lead: "Creator Week 2025 panel speaker list", domain: "creatorweek.example" },
      { q: "Creator Week 2025 Toronto panel", lead: "Creator Week 2025 panel", domain: "creatorweek.example" },
      { q: "Jordan Park collab list", lead: "Jordan Park collabs", domain: "" },
    ];
    const read = new Map([["linkedin.com", 2], ["creatorweek.example", 1]]);
    const out = rankLeads(leads, fp({ names: ["Jordan Park"], locations: ["Toronto"] }), read);
    expect(out.map(l => [l.lead, l.affinity.score])).toEqual([
      ["Jordan Park collabs", 4],
      ["Creator Week 2025 panel", 1],
      ["Creator Week 2025 panel speaker list", -1],
      ["Glow Recipe creator summit workshop", -2],
    ]);
    expect(affinityNote(out[1].affinity)).toBe("mentions Toronto, like you");
    expect(affinityNote(out[0].affinity)).toBe("mentions Jordan Park, linked to you");
    expect(affinityNote(out[2].affinity)).toBe("");
  });

  it("is the same order every time (deterministic)", () => {
    const leads = [{ q: "a b", lead: "" }, { q: "c d", lead: "" }, { q: "Toronto", lead: "" }];
    const once = rankLeads(leads, fp({ locations: ["Toronto"] }), none).map(l => l.q);
    expect(rankLeads(leads, fp({ locations: ["Toronto"] }), none).map(l => l.q)).toEqual(once);
    expect(once).toEqual(["Toronto", "a b", "c d"]);
  });
});

describe("leadDomain and pagesByDomain", () => {
  const read = [
    { url: "https://creatorweek.example/2025/panels", title: "Creator Week 2025 panels" },
    { url: "https://www.glowrecipe.example/team", title: "Our team | Glow Recipe" },
  ];
  it("takes the site: operator, else the read page the lead follows up", () => {
    expect(leadDomain({ q: "site:www.youtube.com Maya", lead: "" }, read)).toBe("youtube.com");
    expect(leadDomain({ q: "Creator Week 2025 Toronto panel", lead: "" }, read)).toBe("creatorweek.example");
    expect(leadDomain({ q: "Glow Recipe founders", lead: "" }, read)).toBe("glowrecipe.example");
    expect(leadDomain({ q: "unrelated thing", lead: "" }, read)).toBe("");
    expect(pagesByDomain(read.map(r => r.url).concat("https://creatorweek.example/x"))).toEqual(new Map([["creatorweek.example", 2], ["glowrecipe.example", 1]]));
  });
});

describe("footprintOf", () => {
  it("reads aLinked people, the orgs given and the profile's world", () => {
    const snap = {
      aLinked: { j: "e1", a: "e0" },
      people: {
        a: { id: "a", name: "Kay Brooks", aliases: [], handles: [], urls: [] },
        j: { id: "j", name: "Jordan Park", aliases: [], handles: ["@jordanpark"], urls: [] },
      },
      normalized: { aboutA: "", goal: { intent: "", domain: "", constraints: [] }, aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: [], locations: ["Toronto"] },
    } as unknown as RunSnapshot;
    expect(footprintOf(snap, ["Glow"])).toEqual(fp({ names: ["Jordan Park"], handles: ["@jordanpark"], orgs: ["Glow"], locations: ["Toronto"] }));
  });
});
