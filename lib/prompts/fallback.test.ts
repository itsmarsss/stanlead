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
