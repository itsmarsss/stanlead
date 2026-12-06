import { describe, expect, it } from "vitest";
import { fallbackPrompt } from "./fallback";
import { hooksPrompt } from "./hooks";

const hooks = [{ hook: "Hosted a launch lunch at Bubble", quote: "We hosted an intimate lunch.", url: "https://example.com/post", date: "2026-11-01" }];

describe("earn-a-link and hooks prompts keep the target's current org", () => {
  it("tells the fallback model where the target works now", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaker", headline: "Creator Manager", org: "BYOMA" }, intent: "a brand deal", hooks });
    expect(p).toContain("There is no warm path yet.");
    expect(p).toContain("Rachel Aaker works at BYOMA now.");
    expect(p).toContain("never suggest promoting, reviewing or tagging another company's product");
  });
  it("adds nothing when the target has no org", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaker" }, intent: "a brand deal", hooks });
    expect(p).not.toContain("works at");
  });
  it("asks the hooks model to name an earlier employer", () => {
    const p = hooksPrompt.build({ name: "Rachel Aaker", org: "BYOMA", pages: [{ url: "https://example.com/post", date: "2026-11-01", text: "x" }] });
    expect(p.startsWith("From these pages, list up to 3 recent")).toBe(true);
    expect(p).toContain("They work at BYOMA now.");
    expect(hooksPrompt.build({ name: "Rachel Aaker", pages: [] })).not.toContain("They work at");
  });
});

describe("earn-a-link prompt with no hooks known", () => {
  const sources = [{ url: "https://example.com/panel", quote: "Rachel Aaker, Creator Manager at BYOMA, spoke on the panel.", date: "2026-10-01" }];
  it("plans from the target's sources and keeps the no-warm-path marker", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaker", org: "BYOMA", why: "Runs creator deals" }, intent: "a brand deal", hooks: [], sources });
    expect(p).toContain("There is no warm path yet.");
    expect(p).toContain("Rachel Aaker works at BYOMA now.");
    expect(p).toContain("No recent posts, talks or launches by Rachel Aaker are known.");
    expect(p).toContain("Why Rachel Aaker fits the goal: Runs creator deals");
    expect(p).toContain('- "Rachel Aaker, Creator Manager at BYOMA, spoke on the panel." (https://example.com/panel, 2026-10-01)');
    expect(p).toContain("Each step's url must be one of the source urls above.");
    expect(p).not.toContain("Each step must use one of the hooks above.");
  });
  it("uses the hooks branch whenever hooks exist", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaker" }, intent: "a brand deal", hooks, sources });
    expect(p).toContain("Each step must use one of the hooks above.");
    expect(p).not.toContain("https://example.com/panel");
  });
});
