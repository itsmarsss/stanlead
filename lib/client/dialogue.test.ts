import { describe, expect, it } from "vitest";
import { dialogueReducer, firstInvalid, INPUT_STEPS, joinName, parseCloseness, parseVouch, restAnswered, splitName, startDialogue, transcript } from "./dialogue";
import type { DialogueAction, DialogueState, DialogueStep } from "./dialogue";
import { LIMITS } from "./limit";

const run = (steps: DialogueStep[], actions: DialogueAction[], s = startDialogue(steps)) =>
  actions.reduce<DialogueState>(dialogueReducer(steps), s);

// The order: first name, last name, about you, the goal, links, people you know.
const answerAll: DialogueAction[] = [
  { type: "set", value: "Kay" }, { type: "next" },
  { type: "set", value: "Brooks" }, { type: "next" },
  { type: "set", value: "Beauty creator" }, { type: "next" },
  { type: "set", value: "Meet a seed investor who backs consumer apps" }, { type: "next" },
];

describe("dialogue: forward", () => {
  it("validates and commits each step, then moves on", () => {
    const s = run(INPUT_STEPS, answerAll);
    expect(s.index).toBe(4);
    expect(s.furthest).toBe(4);
    expect(s.committed).toMatchObject({ goal: "Meet a seed investor who backs consumer apps", first: "Kay", last: "Brooks", about: "Beauty creator" });
    expect(transcript(INPUT_STEPS, s).map(t => t.id)).toEqual(["first", "last", "about", "goal"]);
  });

  it("stays put with an error on an invalid answer, and the error clears on typing", () => {
    const s = run(INPUT_STEPS, [{ type: "set", value: "hey" }, { type: "next" }], { ...startDialogue(INPUT_STEPS), index: 3 });
    expect(s.index).toBe(3);
    expect(s.error).toBe("Your goal needs at least 5 characters.");
    expect(run(INPUT_STEPS, [{ type: "set", value: "hey there" }], s).error).toBeUndefined();
  });

  it("asks the first and last name first, requires both, and lets about be skipped", () => {
    expect(INPUT_STEPS.map(st => st.id)).toEqual(["first", "last", "about", "goal", "links", "knows"]);
    const s = run(INPUT_STEPS, [{ type: "skip" }]);
    expect(s.index).toBe(0);                              // skip does nothing on a required step
    const noLast = run(INPUT_STEPS, [{ type: "set", value: "Kay" }, { type: "next" }, { type: "next" }], s);
    expect(noLast.index).toBe(1);
    expect(noLast.error).toBe("Add your last name to go on.");
    expect(run(INPUT_STEPS, [{ type: "skip" }], noLast).index).toBe(1);
    const t = run(INPUT_STEPS, [{ type: "set", value: "Brooks" }, { type: "next" }, { type: "skip" }], noLast);
    expect(t.index).toBe(3);
    expect(t.committed.about).toBe("");
    expect(run(INPUT_STEPS, [{ type: "skip" }], t).index).toBe(3);   // nor on the goal
  });

  it("enforces the API limits", () => {
    const long = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.goal + 1) }, { type: "next" }],
      { ...startDialogue(INPUT_STEPS), index: 3 });
    expect(long.error).toBe(`Keep the goal under ${LIMITS.goal} characters.`);
    const name = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.name + 1) }, { type: "next" }]);
    expect(name.error).toBe(`Keep your name under ${LIMITS.name} characters.`);
    // First and last together must fit the API's name limit.
    const half = "x".repeat(LIMITS.name / 2);
    const both = run(INPUT_STEPS, [{ type: "set", value: half }, { type: "next" }, { type: "set", value: half }, { type: "next" }]);
    expect(both.index).toBe(1);
    expect(both.error).toBe(`Keep your name under ${LIMITS.name} characters.`);
    const about = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.about + 1) }, { type: "next" }],
      { ...startDialogue(INPUT_STEPS), index: 2 });
    expect(about.error).toBe(`Keep this under ${LIMITS.about} characters.`);
    const links = run(INPUT_STEPS, [{ type: "set", value: "not-a-url" }, { type: "next" }], { ...startDialogue(INPUT_STEPS), index: 4 });
    expect(links.error).toMatch(/https:\/\//);
  });
});

describe("dialogue: back and edit", () => {
  it("going back keeps every answer, including the one in progress", () => {
    const s = run(INPUT_STEPS, [...answerAll, { type: "set", value: "https://kay.example" }, { type: "back" }, { type: "back" }]);
    expect(s.index).toBe(2);
    expect(s.dir).toBe(-1);
    expect(s.values).toMatchObject({ about: "Beauty creator", goal: "Meet a seed investor who backs consumer apps", links: "https://kay.example" });
    const fwd = run(INPUT_STEPS, [{ type: "next" }], s);
    expect(fwd.index).toBe(3);
    expect(fwd.values.links).toBe("https://kay.example");
  });

  it("after going back to fix an answer, Next goes one step on, with the later answers kept", () => {
    const s = run(INPUT_STEPS, [...answerAll, { type: "back" }, { type: "back" }, { type: "back" }, { type: "back" }]);
    expect(s.index).toBe(0);
    const fixed = run(INPUT_STEPS, [{ type: "set", value: "Kai" }, { type: "next" }], s);
    expect(fixed.index).toBe(1);
    expect(fixed.committed.first).toBe("Kai");
    expect(fixed.values.last).toBe("Brooks");
  });
  it("back on the first step does nothing", () => {
    const s = startDialogue(INPUT_STEPS);
    expect(run(INPUT_STEPS, [{ type: "back" }], s)).toBe(s);
  });

  it("clicking an earlier answer jumps there, and Next after the edit goes one step on", () => {
    const s = run(INPUT_STEPS, [...answerAll, { type: "jump", index: 0 }]);
    expect(s.index).toBe(0);
    const edited = run(INPUT_STEPS, [{ type: "set", value: "Kai" }, { type: "next" }], s);
    expect(edited.index).toBe(1);
    expect(edited.committed).toMatchObject({ first: "Kai", last: "Brooks", about: "Beauty creator", goal: "Meet a seed investor who backs consumer apps" });
  });

  it("can't jump past the furthest step reached", () => {
    const s = run(INPUT_STEPS, [answerAll[0], answerAll[1]]);
    expect(run(INPUT_STEPS, [{ type: "jump", index: 4 }], s).index).toBe(1);
  });

  it("a remembered profile lets a returning user jump straight to the goal", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { first: "Kay", last: "Brooks", about: "", links: "", knows: "" }, commit: true }, { type: "jump", index: 3 }]);
    expect(s.index).toBe(3);
    expect(s.furthest).toBe(3);
    expect(restAnswered(INPUT_STEPS, s)).toBe(true);        // so Enter on the goal submits
    // Without the profile, the same jump is refused.
    expect(run(INPUT_STEPS, [{ type: "jump", index: 3 }]).index).toBe(0);
    // A profile saved with a one-word name has no last name: the jump to the goal is refused,
    // and the one to the last name goes through.
    const old = run(INPUT_STEPS, [{ type: "fill", values: { ...splitName("Kay"), about: "", links: "" }, commit: true }]);
    expect(run(INPUT_STEPS, [{ type: "jump", index: 3 }], old).index).toBe(0);
    expect(run(INPUT_STEPS, [{ type: "jump", index: 1 }], old).index).toBe(1);
  });

  it("an edit clears only the steps that depend on it, and only when the value changed", () => {
    const steps: DialogueStep[] = [{ id: "level" }, { id: "detail", dependsOn: ["level"] }, { id: "note", optional: true }];
    const done = run(steps, [
      { type: "set", value: "intro" }, { type: "next" }, { type: "set", value: "10 s" }, { type: "next" }, { type: "set", value: "hi" }, { type: "next" },
    ]);
    const same = run(steps, [{ type: "jump", index: 0 }, { type: "next" }], done);
    expect(same.committed).toMatchObject({ level: "intro", detail: "10 s", note: "hi" });
    expect(same.index).toBe(1);                           // one step on, answer kept
    const changed = run(steps, [{ type: "jump", index: 0 }, { type: "set", value: "advice" }, { type: "next" }], done);
    expect(changed.committed.detail).toBeUndefined();
    expect(changed.values.detail).toBe("");
    expect(changed.committed.note).toBe("hi");            // not dependent: kept
    expect(changed.index).toBe(1);
    expect(changed.furthest).toBe(1);
  });
});

describe("dialogue: prefill and submit", () => {
  it("a remembered profile is committed, so the goal step can submit straight away", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { first: "Kay", last: "Brooks", about: "", links: "", knows: "" }, commit: true }]);
    const atGoal = run(INPUT_STEPS, [{ type: "jump", index: 3 }], s);
    expect(restAnswered(INPUT_STEPS, atGoal)).toBe(true);
    expect(firstInvalid(INPUT_STEPS, s.values)).toBe(3);
    const ready = run(INPUT_STEPS, [{ type: "set", value: "Hire a contractor to renovate my kitchen" }], atGoal);
    expect(firstInvalid(INPUT_STEPS, ready.values)).toBe(-1);
  });

  it("an invalid prefill isn't committed", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { first: "", links: "nope" }, commit: true }]);
    expect(s.committed.first).toBeUndefined();
    expect(s.committed.links).toBeUndefined();
  });
});

describe("names", () => {
  it("split a remembered name into first and last, and join them back", () => {
    expect(splitName("Kay R. Brooks")).toEqual({ first: "Kay", last: "R. Brooks" });
    expect(splitName("  Kay  ")).toEqual({ first: "Kay", last: "" });
    expect(splitName("")).toEqual({ first: "", last: "" });
    expect(joinName(" Kay ", " Brooks ")).toBe("Kay Brooks");
    expect(joinName("Kay", "")).toBe("Kay");
  });
});

describe("free-text answers", () => {
  it("map closeness from words or keys", () => {
    expect(parseCloseness("1")).toBe(3);
    expect(parseCloseness("We know each other well")).toBe(3);
    expect(parseCloseness("2")).toBe(2);
    expect(parseCloseness("met once at a panel")).toBe(2);
    expect(parseCloseness("yes")).toBe(2);
    expect(parseCloseness("who?")).toBeNull();
  });
  it("map a vouch from words", () => {
    expect(parseVouch("Happy to introduce them")).toBe("intro");
    expect(parseVouch("you can mention me")).toBe("mention");
    expect(parseVouch("just some tips")).toBe("advice");
    expect(parseVouch("not now, sorry")).toBe("not_now");
    expect(parseVouch("hmm")).toBeNull();
  });
});
