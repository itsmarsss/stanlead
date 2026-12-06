import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EXAMPLES, ExampleCards } from "./Examples";
import { EXAMPLE_GOALS, GoalInput } from "./GoalInput";

describe("Example goals (D33)", () => {
  it("cover goals beyond creators, each with a category", () => {
    for (const g of ["Find a small web design agency to rebuild our website", "Hire a contractor to renovate my kitchen",
      "Meet a seed investor who backs consumer apps", "Get a guest spot on a small-business podcast",
      "Find a research mentor in computational biology", "Get my first paid brand deal with an indie skincare brand"]) expect(EXAMPLE_GOALS).toContain(g);
    expect(new Set(EXAMPLES.map(e => e.cat)).size).toBe(EXAMPLES.length);
  });

  it("are framed from the person's side, never finding customers or leads", () => {
    const sales = /\b(customers?|clients?|leads?|buyers?|prospects?|sell)\b/i;
    expect(EXAMPLES.filter(e => sales.test(e.goal) || sales.test(e.label))).toEqual([]);
  });

  it("shows three cards with an icon and the goal", () => {
    const html = renderToStaticMarkup(h(ExampleCards, { onPick: () => {} }));
    expect(html.match(/data-example=/g)).toHaveLength(3);
    expect(html.match(/<svg/g)).toHaveLength(3);
    expect(html).toContain(EXAMPLES[0].goal);
  });

  it("keeps the goal field's placeholder for screen readers while the suggestion plays", () => {
    const html = renderToStaticMarkup(h(GoalInput, { onSubmit: () => {} }));
    expect(html).toContain('placeholder="What do you want this year?"');
    expect(html).toContain("Try an example");
  });
});

describe("CharCounter", () => {
  it("is hidden until 80% of the limit, then shows the count; red at the limit", async () => {
    const { CharCounter } = await import("./CharLimit");
    expect(renderToStaticMarkup(h(CharCounter, { length: 100, max: 500, tick: 0 }))).toContain("invisible");
    const near = renderToStaticMarkup(h(CharCounter, { length: 430, max: 500, tick: 0 }));
    expect(near).not.toContain("invisible");
    expect(near).toContain("430 / 500");
    expect(renderToStaticMarkup(h(CharCounter, { length: 500, max: 500, tick: 0 }))).toContain("text-red-600");
  });
});
