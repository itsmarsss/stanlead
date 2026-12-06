// Step 5 (notes) and step 6 (rank) on eval/fixtures/rank-snapshot.json, the worked example in
// dev/docs/05-pipeline.md § Scoring, with the model calls faked (#15).
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { groundSharedContext, noteHash, onVoiceNote } from "../notes";
import { RunEventSchema } from "../schemas";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import { makeTestCtx } from "../testing/ctx";
import type { RunEvent } from "../events";
import type { RunSnapshot } from "../types";
import { notes } from "./5-notes";
import { rank, templateWhy, whyInput, withEveryTap } from "./6-rank";

const fixture = () => {
  const { _comment, ...snap } = JSON.parse(readFileSync("eval/fixtures/rank-snapshot.json", "utf8")) as RunSnapshot & { _comment: string };
  return snap as RunSnapshot;
};
const ranked = (evs: RunEvent[]) => evs.find((e): e is Extract<RunEvent, { type: "path.ranked" }> => e.type === "path.ranked")!;
const JORDAN = "jordan-park@x", SAM = "sam-okafor@x", PRIYA = "priya-shah@glow-recipe", MAYA = "maya-lee@glow-recipe";

// Notes: the transcript decides; why: one sentence per path from its own inputs.
const reply = (prompt: string): unknown => {
  if (prompt.startsWith("The user described")) {
    const said = prompt.match(/Transcript: "([\s\S]*?)"\n/)![1];
    if (/haven't talked in years/.test(said)) return { closenessAdjust: 0, sharedContext: "did two collabs", lastContact: "years_ago", willingToAsk: true };
    if (/don't really want to ask/.test(said)) return { closenessAdjust: 0, sharedContext: "met at a panel once", lastContact: "unknown", willingToAsk: false };
    return { closenessAdjust: 1, sharedContext: "Totally invented context about Paris", lastContact: "recent", willingToAsk: true };
  }
  if (prompt.startsWith("For each path")) {
    const paths = JSON.parse(prompt.match(/PATHS: (\[[\s\S]*\])/)![1]) as { pathId: string; nodes: { name: string }[] }[];
    return { why: paths.map(p => ({ pathId: p.pathId, text: `${p.nodes[1].name} is the link to ${p.nodes.at(-1)!.name}.` })) };
  }
  return undefined;
};

beforeEach(() => stubKeys());
afterEach(() => resetNet());

async function runPhase2Steps(snap: RunSnapshot) {
  const { ctx, events } = makeTestCtx(snap, { step: "rank" });
  await notes.run(ctx);
  await rank.run(ctx);
  for (const e of events) expect(RunEventSchema.safeParse(e).success).toBe(true);
  return { ctx, events };
}

describe("rank on the worked example", () => {
  it("reproduces the order and scores 0.86, 0.62, 0.33, with why, weakest links and only path people", async () => {
    const net = fakeNet({ llm: reply });
    const { ctx, events } = await runPhase2Steps(fixture());
    const e = ranked(events);
    expect(e.paths.map(p => [p.kind, p.nodes.join(">"), Number(p.score.toFixed(2))])).toEqual([
      ["direct", `a>${JORDAN}>${MAYA}`, 0.86],
      ["direct", `a>${SAM}>dev-rao@topicals`, 0.62],
      ["company", `a>${PRIYA}>${MAYA}`, 0.33],
    ]);
    expect(e.paths.map(p => p.weakest.label)).toEqual([
      "Jordan → Maya: collaborated (creatorweek.example)",
      "You → Sam: you know them a bit",
      "Priya works at Glow Recipe",
    ]);
    expect(e.paths[0].why).toBe("Jordan Park is the link to Maya Lee.");
    expect(Object.keys(e.people).sort()).toEqual(["a", "dev-rao@topicals", JORDAN, MAYA, PRIYA, SAM]);
    expect(ctx.snap.paths).toEqual(e.paths);
    expect(net.llm.filter(x => x.prompt.startsWith("For each path"))).toHaveLength(1);
  });

  it("falls back to a template why when the model call fails", async () => {
    fakeNet({ llm: () => undefined });
    const { events } = await runPhase2Steps(fixture());
    const why = ranked(events).paths.map(p => p.why);
    expect(why).toEqual([
      "You know Jordan well, and Jordan and Maya: collaborated (creatorweek.example).",
      "You know Sam a bit, and Sam and Dev: guest appearance (podcast.example).",
      "You know Priya well, and Priya works at Glow Recipe with Maya.",
    ]);
  });

  it("the why prompt gets both names, the relation verb and the weakest link; jargon falls back to the template (D38)", async () => {
    const net = fakeNet({ llm: (prompt: string) => prompt.startsWith("For each path")
      ? { why: [{ pathId: "x", text: "" }, ...JSON.parse(prompt.match(/PATHS: (\[[\s\S]*\])/)![1]).map((p: { pathId: string }, i: number) =>
        ({ pathId: p.pathId, text: i === 0 ? "Per the org evidence, Jordan is a direct route to Maya." : "Fine." }))] }
      : reply(prompt) });
    const { events } = await runPhase2Steps(fixture());
    const prompt = net.llm.find(x => x.prompt.startsWith("For each path"))!.prompt;
    expect(prompt).toContain('"between":["Maya Lee","Jordan Park"],"relation":"collaborated","verb":"collaborated with"');
    expect(prompt).toContain('"weakest":"Jordan → Maya: collaborated (creatorweek.example)"');
    expect(prompt).toContain("End with the weakest link in one clause");
    const why = ranked(events).paths.map(p => p.why);
    expect(why[0]).toBe("You know Jordan well, and Jordan and Maya: collaborated (creatorweek.example).");
    expect(why[1]).toBe("Fine.");
  });

  // Round three: the why told a hosted link backwards; step 6 now lints it (whyInverted).
  const whyCalls = (net: ReturnType<typeof fakeNet>) => net.llm.filter(x => x.prompt.startsWith("For each path"));
  const invertedFake = (second: string) => {
    let n = 0;
    return (prompt: string) => {
      if (!prompt.startsWith("For each path")) return reply(prompt);
      n++;
      const paths = JSON.parse(prompt.match(/PATHS: (\[[\s\S]*\])/)![1]) as { pathId: string; nodes: { name: string }[] }[];
      return { why: paths.map(p => ({ pathId: p.pathId, text: p.nodes.at(-1)!.name === "Dev Rao"
        ? (n === 1 ? "You know Sam, and Sam Okafor was a guest of Dev Rao on Glow Talk." : second)
        : `${p.nodes[1].name} is the link to ${p.nodes.at(-1)!.name}.` })) };
    };
  };
  const debugs = (evs: RunEvent[]) => evs.flatMap(e => (e.type === "debug" && e.kind === "messages" ? [e.detail] : []));

  it("a why that tells a link backwards is regenerated once, for that path only, with the problem named", async () => {
    const net = fakeNet({ llm: invertedFake("You know Sam, and Dev Rao was a guest of Sam Okafor on Glow Talk.") });
    const { events } = await runPhase2Steps(fixture());
    const paths = ranked(events).paths;
    expect(paths.find(p => p.nodes.includes("dev-rao@topicals"))!.why).toBe("You know Sam, and Dev Rao was a guest of Sam Okafor on Glow Talk.");
    expect(paths[0].why).toBe("Jordan Park is the link to Maya Lee.");
    const calls = whyCalls(net);
    expect(calls).toHaveLength(2);
    expect(calls[1].prompt).toContain('states a link backwards; tell it as: "Dev Rao was a guest of Sam Okafor"');
    expect(calls[1].prompt.match(/PATHS: .*/)![0]).not.toContain("Jordan Park");
    expect(debugs(events)).toEqual([expect.objectContaining({ tag: "why.lint", note: expect.stringContaining("fixed on regeneration") })]);
  });

  it("a why still backwards after the regeneration keeps the direction-safe template", async () => {
    const net = fakeNet({ llm: invertedFake("You know Sam, and Sam Okafor was a guest of Dev Rao on Glow Talk.") });
    const { events } = await runPhase2Steps(fixture());
    const dev = ranked(events).paths.find(p => p.nodes.includes("dev-rao@topicals"))!;
    expect(dev.why).toBe("You know Sam a bit, and Sam and Dev: guest appearance (podcast.example).");
    expect(whyCalls(net)).toHaveLength(2);
    expect(debugs(events)).toEqual([expect.objectContaining({ tag: "why.lint", note: expect.stringContaining("kept the template") })]);
  });

  it("a company path through a university is discounted and marked weakOrg for the why prompt (D46)", async () => {
    const snap = fixture();
    for (const id of [PRIYA, MAYA]) snap.people[id] = { ...snap.people[id], org: "University of Toronto" };
    const net = fakeNet({ llm: reply });
    const { events } = await runPhase2Steps(snap);
    const company = ranked(events).paths.find(p => p.kind === "company")!;
    expect(company.linkStrengths[1]).toBe(.12);
    expect(company.weakest.label).toBe("Priya and Maya are both at University of Toronto, a large organisation");
    expect(whyInput(company, snap).weakOrg).toBe(true);
    expect(net.llm.find(x => x.prompt.startsWith("For each path"))!.prompt).toContain('"weakOrg":true');
    expect(templateWhy(company, snap)).toBe("You know Priya well, and Priya and Maya are both at University of Toronto, though maybe not on the same team.");
    for (const p of ranked(events).paths.filter(p => p.kind !== "company")) expect(whyInput(p, snap)).not.toHaveProperty("weakOrg");
  });

  it("a company path at a normal company is not marked weakOrg", async () => {
    fakeNet({ llm: reply });
    const snap = fixture();
    const { events } = await runPhase2Steps(snap);
    const company = ranked(events).paths.find(p => p.kind === "company")!;
    expect(whyInput(company, snap)).not.toHaveProperty("weakOrg");
  });

  it('"two collabs but haven\'t talked in years": closeness kept, dormant badge, score unchanged', async () => {
    fakeNet({ llm: reply });
    const snap = fixture();
    snap.knows[JORDAN].voiceNote = "We did two collabs but haven't talked in years";
    const { ctx, events } = await runPhase2Steps(snap);
    const p = ranked(events).paths.find(x => x.nodes[1] === JORDAN)!;
    expect(p.flags).toEqual(["dormant"]);
    expect(Number(p.score.toFixed(2))).toBe(0.86);
    expect(ctx.snap.parsedNotes[JORDAN]).toMatchObject({ closenessAdjust: 0, sharedContext: "did two collabs", hash: noteHash(snap.knows[JORDAN].voiceNote!) });
  });

  it('"I don\'t really want to ask him": unsure, and the score is halved', async () => {
    fakeNet({ llm: reply });
    const snap = fixture();
    snap.knows[JORDAN].voiceNote = "I don't really want to ask him, it's awkward";
    const { events } = await runPhase2Steps(snap);
    const paths = ranked(events).paths;
    const p = paths.find(x => x.nodes[1] === JORDAN)!;
    expect(p.flags).toEqual(["unsure"]);
    expect(Number(p.score.toFixed(3))).toBe(Number((0.94 * 0.912 / 2).toFixed(3)));
    expect(paths[0].nodes[1]).toBe(SAM);          // the halved path drops below Sam's
  });

  it("tapping a target itself makes a known path", async () => {
    fakeNet({ llm: reply });
    const snap = fixture();
    snap.knows = { [MAYA]: { personId: MAYA, closeness: 3, at: 1 } };
    const { events } = await runPhase2Steps(snap);
    expect(ranked(events).paths.map(p => [p.kind, p.nodes])).toEqual([["known", ["a", MAYA]]]);
  });

  it("with no taps it emits path.ranked with no paths and makes no model call", async () => {
    const net = fakeNet({ llm: reply });
    const snap = fixture();
    snap.knows = {};
    const { ctx, events } = await runPhase2Steps(snap);
    expect(ranked(events)).toMatchObject({ paths: [], people: {} });
    expect(ctx.snap.paths).toEqual([]);
    expect(net.all).toEqual([]);
  });

  it("runs the initials merge first and emits people.merged", async () => {
    fakeNet({ llm: reply });
    const snap = fixture();
    snap.people["maya-l@glow-recipe"] = { id: "maya-l@glow-recipe", name: "Maya L.", aliases: [], handles: [], urls: [], org: "Glow Recipe" };
    snap.near[MAYA].push({ personId: "maya-l@glow-recipe", ring: "org" });
    const { ctx, events } = await runPhase2Steps(snap);
    expect(events.find(e => e.type === "people.merged")).toMatchObject({ into: MAYA, from: ["maya-l@glow-recipe"] });
    expect(ctx.snap.people["maya-l@glow-recipe"]).toBeUndefined();
    expect(ranked(events).paths).toHaveLength(3);
  });
});

describe("notes", () => {
  it("sharedContext keeps its words only if 60% come from the transcript", () => {
    const said = "We did two collabs on YouTube and met at VidCon in 2025, it was great fun";
    expect(groundSharedContext("did two collabs, met at VidCon 2025", said)).toBe("did two collabs, met at VidCon 2025");
    expect(groundSharedContext("old friends from a Paris fashion week trip", said)).toBe("We did two collabs on YouTube and met at VidCon in 2025,");
  });

  it("a tap's voice note is parsed in the background, once per wording, and grounded", async () => {
    const net = fakeNet({ llm: reply });
    const snap = fixture();
    const { ctx } = makeTestCtx(snap, { step: "notes" });
    snap.knows[SAM].voiceNote = "Sam and I host a monthly skincare chat on Discord";
    onVoiceNote(ctx.run, SAM);
    onVoiceNote(ctx.run, SAM);                       // the same note twice: one call
    await new Promise(r => setTimeout(r, 20));
    expect(net.llm).toHaveLength(1);
    expect(snap.parsedNotes[SAM]).toMatchObject({ closenessAdjust: 1, sharedContext: "Sam and I host a monthly skincare chat on Discord" });
    await notes.run(ctx);                            // nothing left to parse
    expect(net.llm).toHaveLength(1);
    snap.knows[SAM].voiceNote = "Sam and I host a monthly skincare chat, every first Monday";
    await notes.run(ctx);                            // changed wording: parsed again
    expect(net.llm).toHaveLength(2);
    delete snap.knows[SAM].voiceNote;
    await notes.run(ctx);                            // note cleared: its parse no longer counts
    expect(snap.parsedNotes[SAM]).toBeUndefined();
  });

  it("the template why uses the shared context when there is one", () => {
    const snap = fixture();
    snap.parsedNotes[JORDAN] = { closenessAdjust: 0, sharedContext: "did two collabs", lastContact: "recent", willingToAsk: true, hash: "h" };
    const path = { id: "p", kind: "company" as const, nodes: ["a", JORDAN, MAYA], edges: [], fit: 1, linkStrengths: [1, .35], score: .35, weakest: { index: 1, label: "" }, flags: [], why: "" };
    expect(templateWhy(path, snap)).toBe("You know Jordan (did two collabs), and Jordan works at Glow Recipe with Maya.");
  });
});

describe("refit: targets re-checked against their own latest posts (D47)", () => {
  const LEFT = { hook: "Wrote about her two years at Glow Recipe, before moving on to later roles", url: "https://maya.example/blog", date: "2026-10-01" };
  const NEUTRAL = { hook: "Launched a new serum line at Topicals", url: "https://topicals.example/news", date: "2026-11-01" };
  const refitReply = (verdict: (id: string) => object | undefined) => (prompt: string): unknown => {
    if (prompt.startsWith("Re-check targets")) {
      const ts = JSON.parse(prompt.match(/TARGETS: (\[.*\])/)![1]) as { id: string }[];
      return { checks: ts.map(t => ({ id: t.id, stillFits: true, reason: "nothing contradicts the fit", kind: null, hookUrl: null, ...verdict(t.id) })) };
    }
    return reply(prompt);
  };
  const withHooks = () => ({ ...fixture(), hooks: { [MAYA]: [LEFT], "dev-rao@topicals": [NEUTRAL] } });

  it("marks a target whose hook says they left stale, caps its fit and ranks its paths last", async () => {
    const net = fakeNet({ llm: refitReply(id => id === MAYA ? { stillFits: false, reason: "moved on from Glow Recipe", kind: "left_org", hookUrl: LEFT.url } : undefined) });
    const { ctx, events } = await runPhase2Steps(withHooks());
    const maya = ctx.snap.targets.find(t => t.person.id === MAYA)!;
    expect(maya.stale).toEqual({ reason: "moved on from Glow Recipe", kind: "left_org", hookUrl: LEFT.url });
    expect(maya.fit).toBe(0.94);                       // kept as scored; capped for ranking only
    expect(ctx.snap.targets.find(t => t.person.id === "dev-rao@topicals")!.stale).toBeUndefined();
    const paths = ranked(events).paths;
    expect(paths.map(p => p.nodes.join(">"))).toEqual([`a>${SAM}>dev-rao@topicals`, `a>${JORDAN}>${MAYA}`, `a>${PRIYA}>${MAYA}`]);
    expect(paths.find(p => p.nodes.at(-1) === MAYA)!.fit).toBe(0.3);
    expect(events.some(e => e.type === "step.progress" && e.message === "Checked targets against their latest posts: Maya Lee (moved on from Glow Recipe) may no longer fit")).toBe(true);
    const refits = net.llm.filter(x => x.prompt.startsWith("Re-check targets"));
    expect(refits).toHaveLength(1);
    expect(refits[0].prompt).toContain(LEFT.hook);
    expect(refits[0].prompt).toContain(NEUTRAL.hook);

    // A rerun with the same hooks asks nothing; new hooks are checked again.
    await rank.run(ctx);
    expect(net.llm.filter(x => x.prompt.startsWith("Re-check targets"))).toHaveLength(1);
  });

  it("changes nothing when the refit call fails, and asks nothing for targets without hooks", async () => {
    const failing = fakeNet({ llm: p => p.startsWith("Re-check targets") ? undefined : reply(p) });
    const { ctx, events } = await runPhase2Steps(withHooks());
    expect(ctx.snap.targets.every(t => !t.stale)).toBe(true);
    expect(ranked(events).paths.map(p => Number(p.score.toFixed(2)))).toEqual([0.86, 0.62, 0.33]);
    expect(failing.llm.some(x => x.prompt.startsWith("Re-check targets"))).toBe(true);
    resetNet(); stubKeys();
    const net = fakeNet({ llm: reply });
    await runPhase2Steps(fixture());
    expect(net.llm.some(x => x.prompt.startsWith("Re-check targets"))).toBe(false);
  });
});

describe("withEveryTap", () => {
  const p = (id: string, nodes: string[], score: number) => ({ id, nodes, score, kind: "intro" }) as unknown as import("../types").Path;
  it("keeps the best path through each tapped person who missed the top, best first", () => {
    const top = [p("p1", ["a", "jordan", "maya"], .6)];
    const rated = [...top, p("p2", ["a", "jordan", "dev"], .5), p("p3", ["a", "nina", "dev"], .2), p("p4", ["a", "nina", "maya"], .3)];
    expect(withEveryTap(top, rated).map(x => x.id)).toEqual(["p1", "p4"]);
  });
});
