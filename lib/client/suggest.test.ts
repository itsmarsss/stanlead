import { describe, expect, it } from "vitest";
import { GOAL_TEMPLATES, goalGhost, suggestGoal } from "./suggest";
import { fitInsert, LIMITS, showCounter } from "./limit";

describe("suggestGoal (inline goal autocomplete)", () => {
  it("completes the starters from a template, keeping the user's casing", () => {
    // The creator examples come first.
    expect(suggestGoal("Find a ")).toBe("designer to build my coaching website");
    expect(suggestGoal("Hire a ")).toBe("video editor for my YouTube channel");
    expect(suggestGoal("Meet a ")).toBe("nutritionist to co-create a meal plan guide");
    expect(suggestGoal("Get a guest spot on ")).toBe("a wellness podcast");
    expect(suggestGoal("Land a ")).toBe("paid brand deal with an activewear brand");
    // The rest of the templates still complete once the user's words diverge.
    expect(suggestGoal("Find a small ")).toBe("web design agency to rebuild our website");
    expect(suggestGoal("Find a research mentor ")).toBe("in computational biology");
    expect(suggestGoal("Get my first ")).toBe("paid brand deal with an indie skincare brand");
    expect(suggestGoal("hire a c")).toBe("ontractor to renovate my kitchen in Austin");
  });

  it("narrows as the user types", () => {
    expect(suggestGoal("Find a d")).toBe("esigner to build my coaching website");
    expect(suggestGoal("Find a designer f")).toBe("or our coffee brand's packaging");
    expect(suggestGoal("Hire a f")).toBe("ractional CFO for our startup");
  });

  it("matches a phrase by the last words when the start is the user's own", () => {
    expect(suggestGoal("I'd love to talk to a podcast h")).toBe("ost who interviews founders");
    expect(suggestGoal("we want a seed inv")).toBe("estor who backs consumer apps");
  });

  it("adds a guiding ending once a short goal names a role", () => {
    expect(suggestGoal("Looking for a plumber")).toBe(" in Austin who can start this month");
    expect(suggestGoal("Looking for a plumber ")).toBe("in Austin who can start this month");
    expect(suggestGoal("We need a lawyer")).toBe(" who handles small-business leases");
  });

  it("never suggests finding customers, clients or leads", () => {
    const sales = /\b(customers?|clients?|leads?|buyers?|prospects?|sell)\b/i;
    expect(GOAL_TEMPLATES.filter(g => sales.test(g))).toEqual([]);
    for (const t of ["Find a ", "Get my first ", "Land a ", "Meet a ", "We need a customer", "Find a client"]) expect(suggestGoal(t)).not.toMatch(sales);
  });

  it("stays quiet when there is nothing useful to add", () => {
    expect(suggestGoal("")).toBe("");
    expect(suggestGoal("F")).toBe("");
    expect(suggestGoal("Find a small web design agency to rebuild our website")).toBe("");
    expect(suggestGoal("Something entirely my own about gardening tomatoes")).toBe("");
    expect(suggestGoal("Find a ", 10)).toBe("");                  // would pass the limit
  });

  it("covers goals well beyond creators", () => {
    for (const w of ["Hire", "investor", "internship", "mentor", "lawyer", "therapist", "intro", "podcast", "brand deal"]) {
      expect(GOAL_TEMPLATES.some(g => g.includes(w))).toBe(true);
    }
  });
});

describe("character limits", () => {
  it("match the API schemas", () => expect(LIMITS).toEqual({ goal: 500, name: 100, about: 200, knowName: 80 }));

  it("keep the part of a paste that fits and flag the rest as rejected", () => {
    expect(fitInsert("hello", 5, 5, " world", 8)).toEqual({ value: "hello wo", caret: 8, rejected: true });
    expect(fitInsert("hello", 5, 5, "!", 8)).toEqual({ value: "hello!", caret: 6, rejected: false });
    expect(fitInsert("hello", 0, 5, "a much longer name", 8)).toEqual({ value: "a much l", caret: 8, rejected: true });
    expect(fitInsert("full", 4, 4, "x", 4)).toEqual({ value: "full", caret: 4, rejected: true });
  });

  it("shows the counter from 80% of the limit", () => {
    expect(showCounter(399, 500)).toBe(false);
    expect(showCounter(400, 500)).toBe(true);
    expect(showCounter(80, 100)).toBe(true);
  });
});

describe("goalGhost (example suggestion in the empty goal field)", () => {
  const ex = "Find a lawyer who handles small-business leases";
  const base = { goal: "", focused: false, active: true, text: "", example: ex };

  it("shows nothing to accept during the blank pause, focused or not", () => {
    expect(goalGhost({ ...base, phase: "pause" }).ghost).toBe("");
    expect(goalGhost({ ...base, phase: "pause", focused: true, active: false })).toEqual({ ghost: "", caret: false });
  });

  it("draws the typing caret while the unfocused cycle runs, so the placeholder can hide", () => {
    expect(goalGhost({ ...base, phase: "pause" }).caret).toBe(true);
    expect(goalGhost({ ...base, phase: "typing", text: "Find" })).toEqual({ ghost: "Find", caret: true });
    expect(goalGhost({ ...base, phase: "hold" })).toEqual({ ghost: ex, caret: false });
  });

  it("freezes the full example once focused mid-cycle, and drops it at an empty beat", () => {
    expect(goalGhost({ ...base, focused: true, active: false, phase: "typing", text: "Find" })).toEqual({ ghost: ex, caret: false });
    expect(goalGhost({ ...base, focused: true, active: false, phase: "deleting", text: "" }).ghost).toBe("");
  });

  it("shows nothing once the user has typed", () => {
    expect(goalGhost({ ...base, goal: "Hi", phase: "hold" })).toEqual({ ghost: "", caret: false });
  });
});
