// Messages for one path (#16, D38): the proper-noun and rubric checks with their one
// regeneration, the style card, the style and tone variants, and the known / company prompt
// rules. The model is faked.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fitWords, messagesInput, styleCardFor, toStyleCard, unknownProperNouns, writeMessages } from "./messages";
import { EASY_OUTS, FORWARD_ENDINGS, FORWARD_PATTERNS, messagesPrompt, newestHook, patternsFor, TOB_NOTES, TOB_PATTERNS, TOD_PATTERNS, type MessagesInput } from "./prompts/messages";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import { RunHandle } from "./registry";
import { makeTestCtx } from "./testing/ctx";
import { RunEventSchema } from "./schemas";
import { messages as messagesStep } from "./steps/7-messages";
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

// Passes the rubric for the Jordan → Maya path unless a test breaks it on purpose.
const msgs = (toD: string, toB = "Jordan, saw your brand-creator trust panel with Maya. Could you intro me? If it's not a fit, no worries. Blurb below."): object => ({
  toB, forwardable: "Wanted to introduce Kay, who reviews oily skin care; Maya's creator fund fits. Want an intro by email?", toD, subjectLine: "Review series",
  talkingPoints: { withB: ["The brand-creator trust panel", "The intro to Maya", "A shout-out for oily skin viewers"], withD: [{ point: "The creator fund", url: "https://glowrecipe.example/blog/creator-fund" }, { point: "The brand-creator trust panel", url: "https://elsewhere.example" }] },
});
const CARD = { sentenceLength: "short", formality: "casual", greeting: "Hey", signOff: null, emoji: "none", punctuation: "plain", phrases: ["test one new serum", "made up phrase"] };
// Routes the style-card call; `write` answers every writing call.
const replies = (write: () => unknown) => (prompt: string) => (prompt.startsWith("Describe how") ? CARD : write());
const writes = (net: { llm: { prompt: string }[] }) => net.llm.filter(x => x.prompt.startsWith("You write warm-introduction"));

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
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund: Sephora loved it. Can we talk?")) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toContain("Do not mention: Sephora");
    expect(out?.flagged).toEqual(["Sephora"]);
    // A url that isn't a hook is dropped; the point is kept because it plainly comes from the evidence.
    expect(out?.messages.talkingPoints.withD.map(p => p.url)).toEqual(["https://glowrecipe.example/blog/creator-fund", null]);
  });

  it("a clean regeneration clears the flag", async () => {
    let n = 0;
    fakeNet({ llm: replies(() => (n++ === 0 ? msgs("Maya, your creator fund: Sephora loved it.") : msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?"))) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(out?.flagged).toBeUndefined();
    expect(out?.messages.toD).toBe("Hey Maya, your creator fund is why I'm writing. Could I send a sample review?");
  });

  it("null when the model fails; nothing is invented", async () => {
    fakeNet({ llm: replies(() => undefined) });
    const snap = snapshot();
    expect(await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" })).toBeNull();
  });

  it("style and tone change the prompt (and so the cache key)", async () => {
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?")) });
    const snap = snapshot();
    const p = path("direct", JM, snap);
    const mine = await writeMessages(undefined, snap, p, { style: "mine" });
    const generic = await writeMessages(undefined, snap, p, { style: "generic", tone: "formal" });
    expect(mine?.messages.style).toBe("mine");
    expect(generic?.messages.style).toBe("generic");
    const [w0, w1] = writes(net);
    expect(w0.prompt).toContain("A'S WRITING SAMPLES (match the voice, never copy the content)");
    expect(w0.prompt).toContain(`A'S VOICE (from A's own writing): short sentences, casual; opens with "Hey"`);
    expect(w1.prompt).not.toContain("WRITING SAMPLES");
    expect(w1.prompt).not.toContain("A'S VOICE");
    expect(w1.prompt).toContain("Write in a clear, friendly, neutral tone");
    expect(w1.prompt).toContain("more formal");
    await writeMessages(undefined, snap, p, { style: "mine" });     // toggling back is a cache hit
    expect(net.llm).toHaveLength(3);                                 // card + mine + generic
  });

  it("a draft that breaks the rubric is rewritten once with the broken rules; the better draft is kept and logged", async () => {
    let n = 0;
    const net = fakeNet({ llm: replies(() => (n++ === 0
      ? msgs("Hi Maya, I hope this finds you well. I'm reaching out about a deal.")
      : msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?", "Hey Jordan, quick question: could you intro me to Maya?"))) });
    const snap = snapshot();
    const h = new RunHandle(snap);
    const events: { type: string; kind?: string; detail?: { note?: string } }[] = [];
    h.subscribe(-1, e => events.push(e as never));
    const out = await writeMessages(h, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toContain("Your last draft broke these rules; fix every one: toD: banned (I hope this finds you well)");
    // The second draft fixed the opener but broke the ask: still one issue fewer, so it is kept.
    expect(out?.messages.toD).toBe("Hey Maya, your creator fund is why I'm writing. Could I send a sample review?");
    expect(out?.lint?.issues.map(i => i.rule)).toEqual(["banned", "shared_ref"]);
    const dbg = events.filter(e => e.type === "debug" && e.kind === "messages");
    expect(dbg).toHaveLength(1);
    expect(dbg[0].detail?.note).toContain("toB: banned (quick question)");
  });

  it("a clean first draft is not rewritten", async () => {
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?")) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(1);
    expect(out?.lint).toBeUndefined();
  });
});

describe("style card", () => {
  it("one call per run, phrases only from A's samples, stored in the snapshot", async () => {
    const net = fakeNet({ llm: replies(() => undefined) });
    const snap = snapshot();
    const [a, b] = await Promise.all([styleCardFor(snap), styleCardFor(snap)]);
    expect(a).toEqual(b);
    expect(net.llm).toHaveLength(1);
    expect(net.llm[0].prompt).toContain("Every Sunday I test one new serum");
    expect(snap.normalized?.styleCard?.phrases).toEqual(["test one new serum"]);
    await styleCardFor(snap);
    expect(net.llm).toHaveLength(1);
  });

  it("toStyleCard trims, nulls empty habits and keeps at most 3 verbatim phrases", () => {
    const c = toStyleCard({ ...CARD, greeting: " ", phrases: ["a b", "a b", "c d", "e f"] } as never, ["a b c d e f"]);
    expect(c.greeting).toBeNull();
    expect(c.phrases).toEqual(["a b", "a b", "c d"]);
  });

  it("with no writing samples, Your voice is the generic prompt and no card is asked for", async () => {
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?")) });
    const snap = snapshot();
    snap.normalized!.styleSamples = [];
    const p = path("direct", JM, snap);
    const mine = await writeMessages(undefined, snap, p, { style: "mine" });
    expect(mine?.messages.style).toBe("mine");
    expect(net.llm).toHaveLength(1);
    expect(net.llm[0].prompt).toContain("Write in a clear, friendly, neutral tone");
    await writeMessages(undefined, snap, p, { style: "generic" });   // the same prompt: a cache hit
    expect(net.llm).toHaveLength(1);
  });
});

describe("step 7", () => {
  it("derives the style card once for all paths; with no samples it says why in a debug event", async () => {
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing. Could I send a sample review?")) });
    const snap = snapshot();
    snap.paths = [path("direct", JM, snap)];
    const { ctx, events } = makeTestCtx(snap, { step: "messages" });
    await messagesStep.run(ctx);
    expect(net.llm.filter(x => x.prompt.startsWith("Describe how"))).toHaveLength(1);
    expect(events.some(e => e.type === "messages.ready")).toBe(true);
    // One 50-character sample: the voice is weak, and the messages say so (round seven).
    expect(events.filter(e => e.type === "debug" && e.kind === "messages").map(e => e.type === "debug" && e.detail.note))
      .toEqual(["Your voice is from 1 short sample (50 characters): weak"]);
    expect(events.find(e => e.type === "messages.ready" && e.messages.voiceStrength === "weak")).toBeTruthy();

    const bare = snapshot();
    bare.normalized!.styleSamples = [];
    bare.paths = [path("direct", JM, bare)];
    const t = makeTestCtx(bare, { step: "messages" });
    await messagesStep.run(t.ctx);
    const dbg = t.events.filter(e => e.type === "debug" && e.kind === "messages");
    expect(dbg.map(e => e.type === "debug" && e.detail.note)).toEqual(["No writing samples from your links: Your voice uses the generic style"]);
    for (const e of t.events) expect(RunEventSchema.safeParse(e).success).toBe(true);
  });
});

describe("prompt variants", () => {
  it("A with no name read is \"\" in the prompt input, never You (D48)", () => {
    const snap = snapshot();
    snap.people.a = { ...snap.people.a!, name: "You" };
    expect(messagesInput(snap, path("direct", JM, snap), "generic").aName).toBe("");
    snap.people.a = { ...snap.people.a!, name: "Kay Brooks" };
    expect(messagesInput(snap, path("direct", JM, snap), "generic").aName).toBe("Kay Brooks");
  });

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
    const direct = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine", undefined, "2026-12-05"));
    expect(direct).toContain('Maya Lee collaborated with Jordan Park: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park"');
    expect(direct).toContain("LINKS (the only way to describe how these people are connected; use these verbs, never stronger ones): Maya Lee collaborated with Jordan Park");
    expect(direct).toContain(`HOOKS ABOUT D: Launched a creator fund (https://glowrecipe.example/blog/creator-fund, 2026-01-20, already happened: past tense; over 6 months ago: say the year with its month ("in January 2026"), LEAD: open with this one)`);
    expect(direct).toContain("TODAY: 2026-12-05");
    expect(direct).toContain("creator brand deals");
    expect(direct).not.toContain("card link below");
  });
});

describe("A's offers in the outreach (D44 follow-up)", () => {
  const OFFERS = [
    { title: "Free oily-skin starter guide", kind: "freebie" as const },
    { title: "4-week oily-skin routine course", kind: "course" as const, price: "$49", url: "https://stan.store/kaybeauty/p/course" },
    { title: "routine call", kind: "coaching" as const, price: "$35" },
    { title: "Acne-safe shelfie templates", kind: "digital product" as const, price: "$9" },
  ];
  const withOffers = (intent?: string) => {
    const snap = snapshot();
    snap.normalized = { ...snap.normalized!, offers: OFFERS, audience: "people with acne-prone skin", ...(intent ? { goal: { ...snap.normalized!.goal, intent } } : {}) };
    return snap;
  };

  it("messagesInput passes at most 3 offers (title, kind, price; freebies last) and the audience", () => {
    const snap = withOffers();
    const i = messagesInput(snap, path("direct", JM, snap), "mine");
    expect(i.offers).toEqual([
      { title: "4-week oily-skin routine course", kind: "course", price: "$49" },
      { title: "routine call", kind: "coaching", price: "$35" },
      { title: "Acne-safe shelfie templates", kind: "digital product", price: "$9" },
    ]);
    expect(i.audience).toBe("people with acne-prone skin");
    const bare = snapshot();
    expect(messagesInput(bare, path("direct", JM, bare), "mine")).not.toHaveProperty("offers");
  });

  it("the prompt lists the offers without prices, allows one in the opener and forward, and skips the ask when B knows A well", () => {
    const snap = withOffers();
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine"));
    expect(p).toContain(`WHAT A SELLS (A's Stan Store, titles as written): "4-week oily-skin routine course" (course); "routine call" (coaching); "Acne-safe shelfie templates" (digital product). FOR: people with acne-prone skin`);
    expect(p).toContain("In toD and the forward, A may be introduced with ONE thing A sells or teaches and who it is for");
    expect(p).toContain("Never more than one offer in a message");
    expect(p).toContain("Never a price.");
    expect(p).toContain("toB: leave A's offers out; B knows A well");               // Jordan: closeness 3
    const sam = messagesPrompt.build(messagesInput(snap, path("direct", ["a", "sam-okafor@x", "dev-rao@topicals"], snap), "mine"));
    expect(sam).toContain("toB: may mention that one offer in a few words");        // Sam: closeness 2
    const known = messagesPrompt.build(messagesInput(snap, path("known", ["a", "maya-lee@glow-recipe"], snap), "generic"));
    expect(known).toContain("In toD, A may be introduced");
    expect(known).not.toContain("toB: ");
  });

  it("prices reach the prompt only when the goal is about pricing", () => {
    const snap = withOffers("Figure out what to charge brands for a sponsored routine video");
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine"));
    expect(p).toContain(`"4-week oily-skin routine course" (course, $49)`);
    expect(p).not.toContain("Never a price.");
  });

  it("without offers the prompt is unchanged", () => {
    const snap = snapshot();
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine"));
    expect(p).not.toContain("WHAT A SELLS");
    expect(p).not.toContain("What A sells");
  });

  it("a draft naming an offer A doesn't sell is rewritten once with the broken rule", async () => {
    let n = 0;
    const net = fakeNet({ llm: replies(() => (n++ === 0
      ? msgs("Maya, your creator fund is why I'm writing. I run the Glass Skin Masterclass.")
      : msgs("Maya, your creator fund is why I'm writing. I run a routine course for acne-prone skin. Could I send a sample review?"))) });
    const snap = withOffers();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toContain(`toD: offer_unknown ("Glass Skin Masterclass" isn't one of A's offers)`);
    expect(out?.messages.toD).toContain("routine course");
    expect(out?.lint).toBeUndefined();
  });
});

describe("message truth (round three)", () => {
  const ids = ["p_glen-schofield@x_ale-gengis-penno@the-party-is-full", "p_ivy-lao@university-of-toronto_hannes-rost@university-of-toronto",
    "p_marinella-gebbia@university-of-toronto_john-a-morris@university-of-toronto", "p_frank-spadafora@x_celine-gouvin@tula-skincare",
    "p_bill-weiss@x_shauna-rudd@ivys-poison", "p_jordan-park@x_maya-lee@glow-recipe", "p_sam-okafor@x_dev-rao@topicals"];

  it("different path ids get different structure patterns, and the same id always the same", () => {
    const got = ids.map(patternsFor);
    expect(new Set(got.map(g => g.toB)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(got.map(g => g.forwardable)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(got.map(g => g.toD)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(got.map(g => JSON.stringify(g))).size).toBe(ids.length);
    expect(patternsFor(ids[0])).toEqual(patternsFor(ids[0]));
    expect(TOB_PATTERNS.length).toBeGreaterThanOrEqual(4);
    expect(FORWARD_PATTERNS.length).toBeGreaterThanOrEqual(4);
    expect(TOD_PATTERNS.length).toBeGreaterThanOrEqual(4);
  });

  it("the prompt names the path's own pattern for each message and bans the round-three template", () => {
    const snap = snapshot();
    const p1 = path("direct", JM, snap), p2 = { ...p1, id: ids[4] };
    const a = messagesPrompt.build(messagesInput(snap, p1, "mine")), b = messagesPrompt.build(messagesInput(snap, p2, "mine"));
    const pa = patternsFor(p1.id);
    expect(a).toContain(`Structure for this message: ${TOB_PATTERNS[pa.toB]}`);
    expect(a).toContain(`Structure for this message: ${FORWARD_PATTERNS[pa.forwardable]}`);
    expect(a).toContain(`The ask's shape for this message: ${TOD_PATTERNS[pa.toD]}`);
    expect(a).not.toBe(b);
    expect(a).toContain(`never\n"X, or Y?"`);
    expect(a).toContain(`"I've written a short blurb you can forward"`);
    expect(a).not.toContain("End with one tiny next step (\"Can I send you her email?\")");
  });

  it("round four: the easy out, the note line and the forward's ending come from pools, one per path by hash", () => {
    expect(EASY_OUTS.length).toBeGreaterThanOrEqual(6);
    expect(FORWARD_ENDINGS.length).toBeGreaterThanOrEqual(6);
    expect(TOB_NOTES.length).toBeGreaterThanOrEqual(6);
    expect(TOB_NOTES.some(n => n.startsWith("don't mention"))).toBe(true);     // the note offer is optional
    const got = ids.map(patternsFor);
    for (const k of ["easyOut", "note", "ending"] as const) expect(new Set(got.map(g => g[k])).size, k).toBeGreaterThanOrEqual(3);
    expect(ids.map(patternsFor)).toEqual(got);
    // Every ask shape ends on a question; none is "…, if it fits."
    for (const t of TOD_PATTERNS) expect(t, t).toMatch(/question/);
    expect(TOD_PATTERNS.join(" ")).not.toContain("if it fits");
    const snap = snapshot();
    const p = path("direct", JM, snap);
    const pr = messagesPrompt.build(messagesInput(snap, p, "mine"));
    const pa = patternsFor(p.id);
    expect(pr).toContain(`for this\n  message use: "${EASY_OUTS[pa.easyOut]}"`);
    expect(pr).toContain(`The forwardable note: ${TOB_NOTES[pa.note].replaceAll("{D}", "Maya")}`);
    expect(pr).toContain(`End with: "${FORWARD_ENDINGS[pa.ending].replaceAll("{A}", "Kay")}"`);
    expect(pr).toContain("Never claim A (or B) watched, read, listened to");
    expect(pr).toContain("toB and toD open with a greeting that names the person");
    expect(pr).toContain("A point you can't source, leave out");
  });

  it("round four: a hook over a year old tells the model to say its year", () => {
    const snap = snapshot();
    snap.hooks["maya-lee@glow-recipe"] = [{ hook: "Panelist at the creator economy workshop", url: "https://glowrecipe.example/ws", date: "2025-08-18" }];
    const pr = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine", undefined, "2026-12-05"));
    expect(pr).toContain(`2025-08-18, already happened: past tense; over 6 months ago: say the year with its month ("in August 2025")`);
  });

  it("round four: a pronoun or invented claim still there after the regeneration is rewritten, never shipped", async () => {
    const bad = () => ({ ...msgs("Maya, your creator fund is why I'm writing. I watched her launch video twice. Could I send a sample review?"),
      forwardable: "Kay Brooks reviews oily skin care. She fits Maya's creator fund. Want an intro by email?" });
    const net = fakeNet({ llm: replies(bad) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toMatch(/toD: invented_fact .*I watched her launch video twice/);
    expect(writes(net)[1].prompt).toContain("forwardable: pronoun");
    expect(out?.messages.toD).toBe("Hey Maya, your creator fund is why I'm writing. Could I send a sample review?");
    expect(out?.messages.forwardable).toBe("Kay Brooks reviews oily skin care. Kay fits Maya's creator fund. Want an intro by email?");
    expect(out?.lint?.issues.some(i => i.rule === "pronoun" || i.rule === "invented_fact")).toBeFalsy();
  });

  it("round four: a toB with no greeting gets one with the name, in the card's greeting word; one '!' at most", async () => {
    fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing! Could I send a sample review?!",
      "Saw your brand-creator trust panel with Maya! Could you intro me? If it's not a fit, no worries!")) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(out?.messages.toB).toBe("Hey Jordan,\n\nSaw your brand-creator trust panel with Maya! Could you intro me? If it's not a fit, no worries.");
    expect(out?.messages.toD).toBe("Hey Maya, your creator fund is why I'm writing! Could I send a sample review?");
  });

  it("old hooks are labelled history only; the newest recent hook is marked to lead", () => {
    const snap = snapshot();
    snap.hooks["maya-lee@glow-recipe"] = [
      { hook: "Posted #OpenForBusiness in March 2020", url: "https://glowrecipe.example/2020", date: "2020-03-24" },
      { hook: "Launched a creator fund", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" },
      { hook: "Spoke on a podcast about creator pay", url: "https://glowrecipe.example/pod", date: "2026-10-02" },
    ];
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine", undefined, "2026-12-05"));
    expect(p).toContain("(https://glowrecipe.example/2020, 2020, OLD (over 18 months ago): history only, never the lead or the thing to act on)");
    expect(p).toContain("(https://glowrecipe.example/pod, 2026-10-02, already happened: past tense, RECENT, LEAD: open with this one)");
    expect(p).toContain(`(https://glowrecipe.example/blog/creator-fund, 2026-01-20, already happened: past tense; over 6 months ago: say the year with its month ("in January 2026"))`);
    // An upcoming event beats a past one.
    snap.hooks["maya-lee@glow-recipe"].push({ hook: "Speaks at Indie Beauty Expo on January 20, 2027", url: "https://glowrecipe.example/expo", date: "2026-11-30" });
    const q = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine", undefined, "2026-12-05"));
    expect(q).toContain("2027-01-20, upcoming, LEAD: open with this one)");
  });

  it("a company path at a university doesn't open on the shared employer", () => {
    const i: MessagesInput = {
      pathId: ids[1], aName: "Sam Idowu", aboutA: "Third-year biochemistry student at UofT, did one summer in a wet lab",
      intent: "Find a research mentor in computational biology for a master's thesis", kind: "company",
      b: { name: "Ivy Lao", headline: "Undergraduate Student" }, d: { name: "Hannes Röst", headline: "Principal Investigator", org: "University of Toronto" },
      sharedContext: null, closeness: 2, edges: [], org: { name: "University of Toronto", quote: "Ivy Lao, Undergraduate Student", url: "https://morris-lab.org/team" },
      hooks: [], styleSamples: [], style: "generic",
    };
    const p = messagesPrompt.build(i);
    expect(p).toContain("Do NOT open on University of Toronto: it is a large institution");
    expect(p).not.toContain("the reason A is asking B: that Ivy Lao is at University of Toronto");
    const small = messagesPrompt.build({ ...i, b: { ...i.b!, org: "Glow Recipe" }, org: { ...i.org!, name: "Glow Recipe" }, d: { ...i.d, org: "Glow Recipe" } });
    expect(small).toContain("the reason A is asking B: that Ivy Lao is at Glow Recipe with Hannes Röst");
  });

  it("the prompt forbids invented audience details and unsupported pronouns", () => {
    const snap = snapshot();
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine"));
    expect(p).toContain(`never "8k followers, mostly indie developers"`);
    expect(p).toContain("Never he/she/his/her/him for A, B or D");
  });

  it("fitWords cuts whole sentences, keeping the greeting, the hook, the ask and the sign-off", () => {
    const toD = "Hi Hannes, you joined the US HUPO webinar on computational proteomics on Nov. 17. I'm a third-year biochemistry student at UofT with one summer of wet lab experience. I'm looking for a computational biology mentor for my master's thesis, starting next fall. I can send a one-page summary of my background and interests. Would you be open to a short meeting?\n\nThanks,\nSam";
    const out = fitWords(toD, 60);
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(60);
    expect(out.startsWith("Hi Hannes, you joined the US HUPO webinar on computational proteomics on Nov. 17.")).toBe(true);
    expect(out).toContain("Would you be open to a short meeting?\n\nThanks,\nSam");
    expect(out).not.toContain("one-page summary");
    expect(fitWords("Short and fine.", 60)).toBe("Short and fine.");
    // The first and last sentences alone are over: keep whole sentences from the start.
    const long = `${"one ".repeat(30)}end. ${"two ".repeat(20)}end. ${"three ".repeat(30)}end?`;
    expect(fitWords(long, 60)).toBe(`${"one ".repeat(30)}end. ${"two ".repeat(20)}end.`);
  });

  it("a draft still over the limit after the regeneration is cut, not kept over length", async () => {
    const long = "Maya, your creator fund is why I'm writing. " + "I make long reviews of oily skin products every week on my channel. ".repeat(6) + "Could I send a sample review?";
    const net = fakeNet({ llm: replies(() => msgs(long)) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "mine" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toMatch(/toD: length \(\d+ words, limit 60: cut at least \d+ words\)/);
    expect(out!.messages.toD.split(/\s+/).length).toBeLessThanOrEqual(60);
    expect(out!.messages.toD).toMatch(/^Hey Maya, your creator fund is why I'm writing\..*Could I send a sample review\?$/s);
    expect(out?.lint?.issues.some(i => i.rule === "length")).toBeFalsy();
  });

  it("round five: the prompt marks job ads, tags and recent hooks, lists each link's verb, and never leads on a job ad", () => {
    const snap = snapshot();
    snap.hooks["maya-lee@glow-recipe"] = [
      { hook: "Hiring a Senior Graphic Designer at Glow Recipe", url: "https://glowrecipe.example/jobs", date: "2026-11-20" },
      { hook: "Tagged in a post analysing the Glow Recipe x OLIPOP collaboration", url: "https://glowrecipe.example/tag", date: "2026-11-25" },
      { hook: "Launched a creator fund", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-10-02" },
    ];
    const p = messagesPrompt.build(messagesInput(snap, path("direct", JM, snap), "mine", undefined, "2026-12-05"));
    expect(p).toContain("(https://glowrecipe.example/jobs, 2026-11-20, already happened: past tense, RECENT, JOB AD: never the opener)");
    expect(p).toContain("TAGGED: someone else's post, not D's work");
    expect(p).toContain("(https://glowrecipe.example/blog/creator-fund, 2026-10-02, already happened: past tense, RECENT, LEAD: open with this one)");
    expect(p).toContain("Never upgrade a");
    expect(p).toContain("never a second request joined on");
    expect(p).toContain("never B's own name in it");
    // A job goal may lead on the job ad.
    expect(newestHook(snap.hooks["maya-lee@glow-recipe"], "2026-12-05", "Get a design job at a skincare brand")?.url).toBe("https://glowrecipe.example/jobs");
    expect(newestHook(snap.hooks["maya-lee@glow-recipe"], "2026-12-05", "Land a paid deal")?.url).toBe("https://glowrecipe.example/blog/creator-fund");
  });

  it("round five: a double ask and a bare sign-off still there after the regeneration are repaired", async () => {
    const net = fakeNet({ llm: replies(() => msgs("Maya, your creator fund is why I'm writing. Could I send a sample review, and would you share your creator brief in return?\n\nThanks,")) });
    const snap = snapshot();
    const out = await writeMessages(undefined, snap, path("direct", JM, snap), { style: "generic" });
    expect(writes(net)).toHaveLength(2);
    expect(writes(net)[1].prompt).toContain("toD: double_ask");
    expect(out?.messages.toD).toBe("Hi Maya, your creator fund is why I'm writing. Could I send a sample review?\n\nThanks,\nKay");
    expect(out?.lint?.issues.some(i => i.rule === "double_ask" || i.rule === "sign_off")).toBeFalsy();
  });
});

describe("round six: the prompt tells a stale D in the past and B at B's own org", () => {
  const i: MessagesInput = {
    pathId: "p_arina_dina", aName: "Erin Tremont", aboutA: "Toronto beauty creator", intent: "First paid brand deal with an indie skincare brand", kind: "company",
    b: { name: "Arina Hemati", headline: "Creative Director", org: "Province Apothecary" },
    d: { name: "Dina Lipton", headline: "Brand Manager", org: "Province Apothecary", stale: { kind: "left_org", reason: "Held Brand Manager role at Province Apothecary until November 2025" } },
    sharedContext: null, closeness: 3, edges: [], org: { name: "Province Apothecary", quote: "Arina Hemati - Creative Director at Province Apothecary", url: "https://ca.linkedin.com/in/arina-hemati" },
    hooks: [], styleSamples: [], style: "generic", today: "2026-12-06",
  };
  it("stale: past tense, where D used to work, never 'with D'", () => {
    const p = messagesPrompt.build(i);
    expect(p).toContain("D MAY HAVE MOVED ON (from Dina's own latest post): Held Brand Manager role at Province Apothecary until November 2025");
    expect(p).toContain("that Arina Hemati is at Province Apothecary, where Dina Lipton used to work");
    expect(p).not.toContain("both work at Province Apothecary:");
    expect(p).toContain("WHERE B WORKS (the only employer the messages may give Arina): Province Apothecary; Creative Director");
    expect(p).toContain('never state it ("I know you well"');
  });
  it("B's profile names another org: no 'you're at' the path's org", () => {
    const p = messagesPrompt.build({ ...i, b: { name: "Arina Hemati", headline: "Founder, Barclay Media", org: "Barclay Media" }, d: { ...i.d, stale: undefined } });
    expect(p).toContain("Arina Hemati's own profile doesn't say Arina works at Province Apothecary");
    expect(p).not.toContain("the reason A is asking B: that Arina Hemati is at Province Apothecary");
  });
  it("messagesInput passes Target.stale, B's org and A's own words", () => {
    const snap = snapshot();
    const t = snap.targets.find(x => x.person.id === "maya-lee@glow-recipe")!;
    t.stale = { kind: "left_org", reason: "Left Glow Recipe in 2025", hookUrl: "https://x.example/p" };
    const got = messagesInput(snap, path("company", ["a", "priya-shah@glow-recipe", "maya-lee@glow-recipe"], snap), "generic");
    expect(got.d.stale).toEqual({ kind: "left_org", reason: "Left Glow Recipe in 2025" });
    expect(got.b?.org).toBe(snap.people["priya-shah@glow-recipe"].org);
    expect(got.aOwn).toContain(snap.goal);
  });
});
