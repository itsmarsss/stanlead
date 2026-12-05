// Messages for one path (#16): the proper-noun check with its one regeneration, the style and
// tone variants, and the known / company prompt rules. The model is faked.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { messagesInput, unknownProperNouns, writeMessages } from "./messages";
import { messagesPrompt } from "./prompts/messages";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import type { Messages, Path, RunSnapshot } from "./types";

const snapshot = (): RunSnapshot => {
  const { _comment, ...s } = JSON.parse(readFileSync("eval/fixtures/rank-snapshot.json", "utf8")) as RunSnapshot & { _comment: string };
  const snap = s as RunSnapshot;
  snap.normalized = {
    aboutA: "Kay Brooks reviews skincare for oily skin on YouTube.", goal: { intent: "Land a paid deal with an indie skincare brand", domain: "creator brand deals", constraints: [] },
    aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: ["Every Sunday I test one new serum on my oily skin."],
  };
  snap.hooks["maya-lee@glow-recipe"] = [{ hook: "Launched a creator fund", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }];
  return snap;
};
const path = (kind: Path["kind"], nodes: string[], snap: RunSnapshot): Path => ({
  id: `p_${nodes.slice(1).join("_")}`, kind, nodes,
  edges: kind === "direct" ? snap.edges.filter(e => [e.from, e.to].includes(nodes[1])) : [],
  orgEvidence: kind === "company" ? snap.people[nodes[1]].orgEvidence : undefined,
  fit: .94, linkStrengths: [1, .9], score: .9, weakest: { index: 1, label: "" }, flags: [], why: "",
});
const JM = ["a", "jordan-park@x", "maya-lee@glow-recipe"];

const msgs = (toD: string, toB = "Hey Jordan, could you introduce me to Maya?"): object => ({
  toB, forwardable: "Kay reviews skincare and would love to meet Maya.", toD, subjectLine: "Review series",
  talkingPoints: { withB: ["Our collab", "The intro", "A shout-out"], withD: [{ point: "The creator fund", url: "https://glowrecipe.example/blog/creator-fund" }, { point: "A series", url: "https://elsewhere.example" }] },
});

beforeEach(() => stubKeys());
afterEach(() => resetNet());

describe("unknownProperNouns", () => {
  const m = (toD: string): Messages => ({ toD, talkingPoints: { withB: [], withD: [] }, style: "mine" });
  it("flags capitalised words that aren't in the inputs, skipping sentence starts and common words", () => {
    expect(unknownProperNouns(m("Hi Maya, I loved the fund. So did Sephora on Monday."), "Maya Lee, creator fund")).toEqual(["Sephora"]);
    expect(unknownProperNouns(m("Thanks again. Saw Maya's post on YouTube."), "Maya")).toEqual([]);
  });
});

describe("writeMessages", () => {
  it("a name not in the inputs triggers one regeneration with 'Do not mention', then is flagged", async () => {
    const net = fakeNet({ llm: () => msgs("Hi Maya, Sephora loved your creator fund. Can we talk?") });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(net.llm).toHaveLength(2);
    expect(net.llm[1].prompt).toContain("Do not mention: Sephora");
    expect(out?.flagged).toEqual(["Sephora"]);
    expect(out?.messages.talkingPoints.withD.map(p => p.url)).toEqual(["https://glowrecipe.example/blog/creator-fund", null]);
  });

  it("a clean regeneration clears the flag", async () => {
    let n = 0;
    fakeNet({ llm: () => (n++ === 0 ? msgs("Hi Maya, Sephora loved your fund.") : msgs("Hi Maya, I loved your creator fund.")) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(out?.flagged).toBeUndefined();
    expect(out?.messages.toD).toBe("Hi Maya, I loved your creator fund.");
  });

  it("null when the model fails; nothing is invented", async () => {
    fakeNet({ llm: () => undefined });
    const snap = snapshot();
    expect(await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" })).toBeNull();
  });

  it("style and tone change the prompt (and so the cache key)", async () => {
    const net = fakeNet({ llm: () => msgs("Hi Maya, I loved your creator fund.") });
    const snap = snapshot();
    const p = path("direct", JM, snap);
    const mine = await writeMessages(undefined, snap, p, { style: "mine" });
    const generic = await writeMessages(undefined, snap, p, { style: "generic", tone: "formal" });
    expect(mine?.messages.style).toBe("mine");
    expect(generic?.messages.style).toBe("generic");
    expect(net.llm[0].prompt).toContain("A'S WRITING SAMPLES (copy tone and length, not content)");
    expect(net.llm[1].prompt).not.toContain("WRITING SAMPLES");
    expect(net.llm[1].prompt).toContain("Write in a clear, friendly, neutral tone.");
    expect(net.llm[1].prompt).toContain("more formal");
    await writeMessages(undefined, snap, p, { style: "mine" });     // toggling back is a cache hit
    expect(net.llm).toHaveLength(2);
  });
});

describe("prompt variants", () => {
  it("company paths say the link is the org, never personal; known paths ask for toD only", () => {
    const snap = snapshot();
    const company = messagesPrompt.build(messagesInput(snap, path("company", ["a", "priya-shah@glow-recipe", "maya-lee@glow-recipe"], snap), "mine"));
    expect(company).toContain("Priya Shah and Maya Lee both work at Glow Recipe");
    expect(company).toContain("This is NOT a personal relationship.");
    expect(company).toContain("must NOT claim or imply that B knows D personally");
    const known = messagesPrompt.build(messagesInput(snap, path("known", ["a", "maya-lee@glow-recipe"], snap), "mine"));
    expect(known).toContain(`Write JSON {"toD","subjectLine","talkingPoints"}`);
    expect(known).toContain("Write as a re-connection; no intro is needed.");
    expect(known).not.toContain("toB (<= 90 words)");
    const direct = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine"));
    expect(direct).toContain('collaborated: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park"');
    expect(direct).toContain("HOOKS ABOUT D: Launched a creator fund (https://glowrecipe.example/blog/creator-fund, 2026-01-20)");
  });
});
