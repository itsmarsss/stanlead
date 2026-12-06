import { describe, expect, it } from "vitest";
import { dialogueReducer, firstInvalid, INPUT_STEPS, parseCloseness, parseVouch, restAnswered, startDialogue, transcript } from "./dialogue";
import type { DialogueAction, DialogueState, DialogueStep } from "./dialogue";
import { LIMITS } from "./limit";

const run = (steps: DialogueStep[], actions: DialogueAction[], s = startDialogue(steps)) =>
  actions.reduce<DialogueState>(dialogueReducer(steps), s);

const answerAll: DialogueAction[] = [
  { type: "set", value: "Meet a seed investor who backs consumer apps" }, { type: "next" },
  { type: "set", value: "Kay Brooks" }, { type: "next" },
  { type: "set", value: "Beauty creator" }, { type: "next" },
];

describe("dialogue: forward", () => {
  it("validates and commits each step, then moves on", () => {
    const s = run(INPUT_STEPS, answerAll);
    expect(s.index).toBe(3);
    expect(s.furthest).toBe(3);
    expect(s.committed).toMatchObject({ goal: "Meet a seed investor who backs consumer apps", name: "Kay Brooks", about: "Beauty creator" });
    expect(transcript(INPUT_STEPS, s).map(t => t.id)).toEqual(["goal", "name", "about"]);
  });

  it("stays put with an error on an invalid answer, and the error clears on typing", () => {
    const s = run(INPUT_STEPS, [{ type: "set", value: "hey" }, { type: "next" }]);
    expect(s.index).toBe(0);
    expect(s.error).toBe("Add a goal (5+ characters).");
    expect(run(INPUT_STEPS, [{ type: "set", value: "hey there" }], s).error).toBeUndefined();
  });

  it("requires a name but lets about and links be skipped", () => {
    const s = run(INPUT_STEPS, [{ type: "set", value: "Find a lawyer for my lease" }, { type: "next" }, { type: "skip" }]);
    expect(s.index).toBe(1);                              // skip does nothing on a required step
    const t = run(INPUT_STEPS, [{ type: "set", value: "Kay" }, { type: "next" }, { type: "skip" }], s);
    expect(t.index).toBe(3);
    expect(t.committed.about).toBe("");
  });

  it("enforces the API limits", () => {
    const long = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.goal + 1) }, { type: "next" }]);
    expect(long.error).toBe(`Keep the goal under ${LIMITS.goal} characters.`);
    const name = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.name + 1) }, { type: "next" }],
      { ...startDialogue(INPUT_STEPS), index: 1 });
    expect(name.error).toBe(`Keep your name under ${LIMITS.name} characters.`);
    const about = run(INPUT_STEPS, [{ type: "set", value: "x".repeat(LIMITS.about + 1) }, { type: "next" }],
      { ...startDialogue(INPUT_STEPS), index: 2 });
    expect(about.error).toBe(`Keep this under ${LIMITS.about} characters.`);
    const links = run(INPUT_STEPS, [{ type: "set", value: "not-a-url" }, { type: "next" }], { ...startDialogue(INPUT_STEPS), index: 3 });
    expect(links.error).toMatch(/https:\/\//);
  });
});

describe("dialogue: back and edit", () => {
  it("going back keeps every answer, including the one in progress", () => {
    const s = run(INPUT_STEPS, [...answerAll, { type: "set", value: "https://kay.example" }, { type: "back" }, { type: "back" }]);
    expect(s.index).toBe(1);
    expect(s.dir).toBe(-1);
    expect(s.values).toMatchObject({ name: "Kay Brooks", about: "Beauty creator", links: "https://kay.example" });
    const fwd = run(INPUT_STEPS, [{ type: "next" }, { type: "next" }], s);
    expect(fwd.index).toBe(3);
    expect(fwd.values.links).toBe("https://kay.example");
  });

  it("back on the first step does nothing", () => {
    const s = startDialogue(INPUT_STEPS);
    expect(run(INPUT_STEPS, [{ type: "back" }], s)).toBe(s);
  });

  it("clicking an earlier answer jumps there, and Next after the edit returns to where you were", () => {
    const s = run(INPUT_STEPS, [...answerAll, { type: "jump", index: 0 }]);
    expect(s.index).toBe(0);
    expect(s.returnTo).toBe(3);
    const edited = run(INPUT_STEPS, [{ type: "set", value: "Find a lawyer who handles small-business leases" }, { type: "next" }], s);
    expect(edited.index).toBe(3);
    expect(edited.committed).toMatchObject({ goal: "Find a lawyer who handles small-business leases", name: "Kay Brooks", about: "Beauty creator" });
  });

  it("can't jump past the furthest step reached", () => {
    const s = run(INPUT_STEPS, [answerAll[0], answerAll[1]]);
    expect(run(INPUT_STEPS, [{ type: "jump", index: 3 }], s).index).toBe(1);
  });

  it("a remembered profile lets the goal step jump ahead to the name (\"as Kay · change\")", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { name: "Kay", about: "", links: "" }, commit: true }, { type: "jump", index: 1 }]);
    expect(s.index).toBe(1);
    expect(s.furthest).toBe(1);
    // Without the profile, the same jump is refused.
    expect(run(INPUT_STEPS, [{ type: "jump", index: 2 }]).index).toBe(0);
  });

  it("an edit clears only the steps that depend on it, and only when the value changed", () => {
    const steps: DialogueStep[] = [{ id: "level" }, { id: "detail", dependsOn: ["level"] }, { id: "note", optional: true }];
    const done = run(steps, [
      { type: "set", value: "intro" }, { type: "next" }, { type: "set", value: "10 s" }, { type: "next" }, { type: "set", value: "hi" }, { type: "next" },
    ]);
    const same = run(steps, [{ type: "jump", index: 0 }, { type: "next" }], done);
    expect(same.committed).toMatchObject({ level: "intro", detail: "10 s", note: "hi" });
    expect(same.index).toBe(2);
    const changed = run(steps, [{ type: "jump", index: 0 }, { type: "set", value: "advice" }, { type: "next" }], done);
    expect(changed.committed.detail).toBeUndefined();
    expect(changed.values.detail).toBe("");
    expect(changed.committed.note).toBe("hi");            // not dependent: kept
    expect(changed.index).toBe(1);                        // can't skip the cleared step
    expect(changed.furthest).toBe(1);
  });
});

describe("dialogue: prefill and submit", () => {
  it("a remembered profile is committed, so the goal step can submit straight away", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { name: "Kay", about: "", links: "" }, commit: true }]);
    expect(s.index).toBe(0);
    expect(restAnswered(INPUT_STEPS, s)).toBe(true);
    expect(firstInvalid(INPUT_STEPS, s.values)).toBe(0);
    const ready = run(INPUT_STEPS, [{ type: "set", value: "Hire a contractor to renovate my kitchen" }], s);
    expect(firstInvalid(INPUT_STEPS, ready.values)).toBe(-1);
  });

  it("an invalid prefill isn't committed", () => {
    const s = run(INPUT_STEPS, [{ type: "fill", values: { name: "", links: "nope" }, commit: true }]);
    expect(s.committed.name).toBeUndefined();
    expect(s.committed.links).toBeUndefined();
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
