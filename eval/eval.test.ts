// The eval harness (#25) on the fake world: it passes with 0 blocking failures, its model audit
// catches every deliberate bad output in eval/fixtures/research/world.ts, a corrupted cached page
// fails the edge check (exit 1), leaks planted in a finished run are caught, and live mode refuses
// without keys.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../lib/db";
import { registry } from "../lib/registry";
import { fakeNet, resetNet, stubKeys } from "../lib/testing/fakeNet";
import type { RunSnapshot } from "../lib/types";
import { OFFER_FAKE, URL as U } from "./fixtures/research/world";
import {
  blockingFailures, checkCards, checkEdges, checkFallback, checkFallbackFresh, checkMessageCourtesy, checkMessageFacts, checkOfferMentions, checkWhyPronouns, checkWhyDirection, checkTalkingPoints, checkTargetView, outputChecks,
  blockingFailures, checkCards, checkEdges, checkFallback, checkFallbackFresh, checkFallbackTarget, checkMessageFacts, checkOfferMentions, checkWhyDirection, checkTalkingPoints, checkTargetView, outputChecks,
} from "./checks";
import { format, liveGoals, parseArgs, Refused } from "./cli";
import { cachedPageText, evalOffline, OFFLINE_GOALS, recordingWorld, runGoal } from "./harness";
import { world } from "./fixtures/research/world";

beforeEach(() => stubKeys());
afterEach(() => {
  resetNet();
  registry.clear();
  db().exec("DELETE FROM runs; DELETE FROM run_events; DELETE FROM cards; DELETE FROM vouches;");
});

describe("npm run eval, offline", () => {
  it("passes with 0 blocking failures and catches every deliberate bad model output", async () => {
    const r = await evalOffline();
    expect(r.synthetic).toBe(true);
    expect(r.goals.map(g => g.status)).toEqual(["completed", "completed"]);
    expect(r.summary.blockingFailures).toBe(0);
    expect(r.summary.edgesChecked).toBeGreaterThan(0);
    expect(r.summary.recognitionYield).toEqual({ goals: 1, withRecognised: 1 });
    expect(r.summary.demoPathTop3).toBe(true);
    for (const g of r.goals) for (const c of g.checks) expect(c.failures, c.name).toEqual([]);

    const caught = r.goals.flatMap(g => g.caught.map(c => `${c.where} | ${c.kind} | ${c.detail}`));
    // The orbit link the panel page doesn't support, and the team member it never names.
    expect(caught.some(c => c.startsWith("orbit | quote not on its page | Lena Ortiz"))).toBe(true);
    expect(caught.some(c => c.startsWith("people | quote not on its page | Nina Volkova"))).toBe(true);
    // The made-up hook quote, the non-hook talking-point link and the non-hook fallback step.
    expect(caught.some(c => c.startsWith("hooks | quote not on its page") && c.includes("Milan"))).toBe(true);
    expect(caught.filter(c => c === "messages | link not in the prompt | https://made-up.example/not-a-hook")).toHaveLength(3);
    expect(caught).toContain("fallback | link not in the prompt | https://made-up.example/team");
    // The made-up place quote (D39): dropped by the place check, counted here.
    expect(caught.some(c => c.startsWith('orbit | quote not on its page | place "Milan Beauty Summit"'))).toBe(true);
    expect(caught).toHaveLength(8);
    // D39: the shared place and the lead ordering checks ran and passed on both goals.
    for (const g of r.goals) {
      expect(g.checks.find(c => c.name === "Expected shared place found")).toMatchObject({ checked: 1, failures: [] });
      expect(g.checks.find(c => c.name === "Lead affinity: first lead")).toMatchObject({ checked: 1, failures: [] });
      expect(g.checks.find(c => c.name === "Shared places re-verified")!.checked).toBeGreaterThan(0);
      // D43: Kay's Stan Store offers are read offline and re-checked on the cached store page.
      expect(g.checks.find(c => c.name === "Expected offers read from the store")).toMatchObject({ checked: 1, failures: [] });
      expect(g.checks.find(c => c.name === "Offers on A's store page")).toMatchObject({ checked: 2, failures: [] });
    }

    const text = format(r);
    expect(text).toContain("OFFLINE · SYNTHETIC");
    expect(text).toContain("no number below is a live measurement");
    expect(text).toContain("PASS");
  });

  it("--corrupt overwrites a cached page and the hallucination check fails", async () => {
    const r = await evalOffline({ corrupt: true });
    expect(r.goals[0].corrupted).toMatch(/^https:\/\//);
    const edges = r.goals[0].checks.find(c => c.name.startsWith("Edges"))!;
    expect(edges.failures.length).toBeGreaterThan(0);
    expect(edges.failures[0]).toContain("quote_not_found");
    expect(r.summary.blockingFailures).toBeGreaterThan(0);
    expect(format(r)).toContain("FAIL:");
  });
});

// A finished fake-world run with paths, messages and hooks, to plant leaks in.
async function finished(): Promise<RunSnapshot> {
  fakeNet(recordingWorld(world, []));
  const { snap } = await runGoal(OFFLINE_GOALS[0], 60_000);
  expect(snap.status).toBe("completed");
  expect(blockingFailures(outputChecks(snap, cachedPageText))).toBe(0);
  return structuredClone(snap);
}

describe("output checks catch what got through", () => {
  it("an edge whose quote isn't on its page", async () => {
    const snap = await finished();
    snap.edges[0] = { ...snap.edges[0], evidenceQuote: "They co-founded a skincare company together in 2019, says the page." };
    expect(checkEdges(snap, cachedPageText).failures).toHaveLength(1);
  });

  it("skips the user's own data (D29) instead of failing it, and still checks everything else", async () => {
    const snap = await finished();
    const before = checkEdges(snap, cachedPageText);
    snap.people.sam = { id: "sam", name: "Sam Ortiz", aliases: [], handles: [], urls: [], org: "Glow Recipe",
      orgEvidence: { url: "https://www.linkedin.com/in/sam-ortiz-example", quote: "Brand Manager at Glow Recipe (your LinkedIn connection)", via: "import" } };
    snap.edges.push({ id: "e_import", from: "a", to: "sam", relation: "other", evidenceUrl: "https://www.linkedin.com/in/sam-ortiz-example",
      evidenceQuote: "Brand Manager at Glow Recipe (your LinkedIn connection)", evidenceVia: "import", pageDate: "unknown", confidence: 0.5, foundVia: ["import"] });
    snap.edges.push({ id: "e_shot", from: snap.targets[0].person.id, to: "sam", relation: "other", evidenceUrl: "",
      evidenceQuote: "Shown as a mutual connection of Maya Lee on Instagram (your screenshot)", evidenceVia: "screenshot", pageDate: "unknown", confidence: 0.5, foundVia: ["screenshot"] });
    const after = checkEdges(snap, cachedPageText);
    expect(after.failures).toEqual([]);
    expect(after.checked).toBe(before.checked);
    expect(after.skipped).toBe(before.skipped! + 2);
    expect(blockingFailures(outputChecks(snap, cachedPageText))).toBe(0);
  });

  it("a talking-point link and an earn-a-link step that aren't hooks", async () => {
    const snap = await finished();
    const p = snap.paths![0];
    snap.messages[p.id].talkingPoints.withD[1].url = "https://made-up.example/not-a-hook";
    expect(checkTalkingPoints(snap).failures).toEqual([expect.stringContaining("made-up.example")]);
    snap.fallback = { dId: p.nodes.at(-1)!, steps: [{ action: "Email the team", where: "x", url: U.team, why: "y" }] };
    expect(checkFallback(snap).failures).toHaveLength(1);
  });

  it("an earn-a-link step for a target with no hooks may cite only that target's checked sources", async () => {
    const snap = await finished();
    const t = snap.targets[0];
    snap.hooks[t.person.id] = [];
    snap.fallback = { dId: t.person.id, steps: [{ action: "Comment on the page", where: "x", url: t.sourceUrl, why: "y" }] };
    expect(checkFallback(snap).failures).toEqual([]);
    snap.fallback.steps.push({ action: "Email the team", where: "x", url: "https://made-up.example/team", why: "y" });
    expect(checkFallback(snap).failures).toEqual([expect.stringContaining("made-up.example")]);
  });

  it("a message or earn-a-link step naming an offer A doesn't sell (D44)", async () => {
    const snap = await finished();
    const p = snap.paths![0];
    expect(snap.normalized?.offers?.map(o => o.title)).toContain("Oily Skin Routine Course");
    snap.messages[p.id].toD += " I also run the Oily Skin Routine Course.";
    expect(checkOfferMentions(snap).failures).toEqual([]);
    snap.messages[p.id].toD += ` And the ${OFFER_FAKE}.`;
    expect(checkOfferMentions(snap).failures).toEqual([expect.stringContaining("Glass Skin Masterclass")]);
    snap.messages[p.id].toD = snap.messages[p.id].toD.replace(` And the ${OFFER_FAKE}.`, "");
    snap.fallback = { dId: p.nodes.at(-1)!, steps: [{ action: "Send her the outline of your Acne Reset Bootcamp", where: "x", url: U.team, why: "y" }] };
    expect(checkOfferMentions(snap).failures).toEqual([expect.stringContaining("Acne Reset Bootcamp")]);
  });

  it("a why that turns a link around, a pronoun or audience detail not in the inputs, a step acting on an old hook (round three)", async () => {
    const snap = await finished();
    expect(checkWhyDirection(snap).failures).toEqual([]);
    expect(checkMessageFacts(snap).failures).toEqual([]);
    const p = snap.paths!.find(x => x.kind === "direct")!;
    const e = p.edges.find(x => x.from === p.nodes[1] || x.to === p.nodes[1])!;
    const [from, to] = [snap.people[e.from].name, snap.people[e.to].name];
    snap.people[e.from] = { ...snap.people[e.from], headline: "Brand lead" };
    snap.people[e.to] = { ...snap.people[e.to], headline: "Brand lead" };
    p.edges = p.edges.map(x => (x === e ? { ...x, relation: "hosted" } : x));
    p.why = `You know them, and ${to} hosted ${from} on a show.`;
    expect(checkWhyDirection(snap).failures).toHaveLength(1);
    snap.messages[p.id].forwardable += " She has 90k followers, mostly founders.";
    expect(checkMessageFacts(snap).failures).toEqual([expect.stringMatching(/pronoun.*invented_fact/)]);
    const dId = p.nodes.at(-1)!;
    snap.hooks[dId] = [{ hook: "Posted #OpenForBusiness in March 2020", url: U.team, date: "2020-03-24" }];
    snap.fallback = { dId, steps: [{ action: "Comment on the March 2020 #OpenForBusiness post", where: "x", url: U.team, why: "y" }] };
    expect(checkFallbackFresh(snap).failures).toHaveLength(1);
    expect(blockingFailures([checkWhyDirection(snap), checkMessageFacts(snap), checkFallbackFresh(snap)])).toBe(0);
    // D47: a stale earn-a-link target while another target still fits is reported, not blocking.
    expect(checkFallbackTarget(snap).failures).toEqual([]);
    const t = snap.targets.find(x => x.person.id === dId)!;
    t.stale = { reason: "left the org", kind: "left_org", hookUrl: U.team };
    expect(checkFallbackTarget(snap).failures).toHaveLength(1);
    expect(checkFallbackTarget(snap).blocking).toBe(false);
  });

  it("round four: a message with no greeting or a statement ask, and a why with a pronoun nothing uses (reported)", async () => {
    const snap = await finished();
    const p = snap.paths![0];
    expect(checkMessageCourtesy(snap).failures).toEqual([]);
    snap.messages[p.id].toD = "I'd love to be considered for a paid series, if it fits.";
    expect(checkMessageCourtesy(snap).failures.find(f => f.startsWith(p.id))).toMatch(/toD greeting.*toD ask_question/);
    expect(checkWhyPronouns(snap).failures).toEqual([]);
    p.why = "You know them, and she works with the target.";
    expect(checkWhyPronouns(snap).failures).toEqual([expect.stringContaining('"she"')]);
    expect(blockingFailures([checkMessageCourtesy(snap), checkWhyPronouns(snap)])).toBe(0);
  });

  it("a card receipt that isn't a verified edge, and a target view carrying the token or toB", async () => {
    const snap = await finished();
    snap.paths![0].edges[0] = { ...snap.paths![0].edges[0], evidenceQuote: "A quote nobody verified, long enough to pass." };
    expect(checkCards(snap).failures).toEqual([expect.stringContaining("isn't a verified edge")]);
    const v = checkTargetView([
      { id: "c1", token: "tok123", json: '{"id":"c1"}' },
      { id: "c2", token: "tok456", json: '{"id":"c2","bridgeUrl":"/c/c2?k=tok456"}' },
      { id: "c3", token: "tok789", toB: "Hey Jordan", json: '{"id":"c3","toB":"Hey Jordan"}' },
    ]);
    expect(v.checked).toBe(3);
    expect(v.failures.map(f => f.slice(0, 2))).toEqual(["c2", "c3", "c3"]);
  });
});

describe("live mode", () => {
  const args = parseArgs(["--live"]);

  it("refuses cleanly without keys, naming them and running nothing", () => {
    expect(() => liveGoals(args, {})).toThrow(Refused);
    expect(() => liveGoals(args, {})).toThrow(/OPENROUTER_API_KEY, MODEL_FAST, MODEL_STRONG, SEARCH_API_KEY are not set.*Nothing was run/s);
    expect(() => liveGoals(args, { OPENROUTER_API_KEY: "k", MODEL_FAST: "f", MODEL_STRONG: "s" })).toThrow(/SEARCH_API_KEY is not set/);
  });

  it("refuses a goals file that's missing or still has TODOs", () => {
    const keys = { OPENROUTER_API_KEY: "k", MODEL_FAST: "f", MODEL_STRONG: "s", SEARCH_API_KEY: "e" };
    expect(() => liveGoals({ ...args, goals: "eval/no-such-goals.json" }, keys)).toThrow(/doesn't exist/);
    expect(() => liveGoals({ ...args, goals: "eval/goals.example.json" }, keys)).toThrow(/TODO/);
  });

  it("--corrupt is offline only", () => {
    expect(() => parseArgs(["--live", "--corrupt"])).toThrow(Refused);
  });
});
