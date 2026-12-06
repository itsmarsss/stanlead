import { describe, expect, it } from "vitest";
import { build, schema } from "./refit";

const rhami = {
  id: "rhami-aboud", name: "Rhami Aboud", org: "Arch", headline: "Founder, Arch web studio", fitReason: "Runs a web studio that builds SaaS sites",
  hooks: [
    { hook: "Stopped working with SaaS companies, and Arch now works exclusively with mission-driven coaches and brands", url: "https://arch.example/post", date: "2026-03-17" },
    { hook: "Spoke at a 2021 design meetup", url: "https://meetup.example/2021", date: "2021-05-01" },
  ],
};

describe("refit prompt (D47)", () => {
  it("gives each target's fit reason, org and hooks with dates and age labels, sorted by id", () => {
    const p = build({ intent: "Hire a web agency", mustHave: ["agency experienced with B2B SaaS websites"], today: "2026-12-06",
      targets: [rhami, { ...rhami, id: "abe", name: "Abe", hooks: [] }] });
    expect(p).toContain('MUST-HAVES the target was chosen against: "agency experienced with B2B SaaS websites"');
    expect(p).toContain("Today is 2026-12-06");
    expect(p).toContain("stillFits:false ONLY when a hook explicitly says");
    expect(p).toContain("When unsure");
    const targets = JSON.parse(p.match(/TARGETS: (\[.*\])/)![1]);
    expect(targets.map((t: { id: string }) => t.id)).toEqual(["abe", "rhami-aboud"]);
    expect(targets[1].whyChosen).toBe(rhami.fitReason);
    expect(targets[1].hooks.map((h: { age: string }) => h.age)).toEqual(["past", "old"]);
  });

  it("parses a verdict with or without a kind", () => {
    const out = schema.parse({ checks: [
      { id: "x", stillFits: false, reason: "stopped serving SaaS", kind: "stopped_segment", hookUrl: "https://arch.example/post" },
      { id: "y", stillFits: true, reason: "nothing contradicts the fit", kind: null, hookUrl: null },
    ] });
    expect(out.checks.map(c => c.stillFits)).toEqual([false, true]);
  });
});

import { departureIn } from "./refit";
describe("departureIn (code backstop, live Dec 6)", () => {
  const u = "https://www.linkedin.com/posts/coleatkinson_thank-you-shopify";
  it("flags a farewell hook and a 'before {other org}' hook", () => {
    expect(departureIn("Shopify", [{ text: "At Shopify, before Lightspeed Commerce: posted a farewell thanking colleagues", url: u }])?.url).toBe(u);
    expect(departureIn("Shopify", [{ text: "At Shopify, before Lightspeed Commerce: praised his article", url: u }])).not.toBeNull();
  });
  it("flags joining a team at another org", () => {
    expect(departureIn("Shopify", [{ text: "I am thrilled to be joining Brandon Chatreau and the team at Lightspeed Golf this week!", url: u }])).not.toBeNull();
  });
  it("does not flag neutral posts or joining within the same org", () => {
    expect(departureIn("Shopify", [{ text: "Excited to share our Shopify Markets launch", url: u }])).toBeNull();
    expect(departureIn("Shopify", [{ text: "Thrilled to be joining the Shopify Flow team", url: u }])).toBeNull();
    expect(departureIn("Shopify", [{ text: "Roberto tagged Cole on his January 2026 guide", url: u }])).toBeNull();
  });
});
