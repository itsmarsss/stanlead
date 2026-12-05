import { describe, expect, it } from "vitest";
import { FEED_CAP, fromSnapshot, initial, msgKey, push, reducer } from "./state";
import type { Action, UIState } from "./state";
import type { RunEvent } from "@/lib/events";
import { loadPhase } from "@/lib/mock/fixtures";
import { emptySnapshot } from "@/lib/testing/ctx";
import type { Person } from "@/lib/types";

const ev = (e: RunEvent): Action => ({ type: "event", event: e });
const run = (s: UIState, ...actions: Action[]) => actions.reduce(reducer, s);
const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });
const started = (seq = 0): RunEvent => ({ seq, t: 0, type: "run.started", runId: "r_1", replay: false, phase: 1 });
const orbit = (s0: UIState = initial) => run(s0, { type: "submit", profile: { name: "Kay", links: [] }, goal: "get a brand deal" });
const maya = person("maya", "Maya Lee", { org: "Glow Recipe" });
const target: RunEvent = { seq: 1, t: 1, type: "target.found", target: { person: maya, fit: .94, fitReason: "r", sourceUrl: "https://x.example", sourceQuote: "q", named: false } };

describe("reducer", () => {
  it("submit switches to the orbit and keeps mock mode", () => {
    const s = orbit({ ...initial, mock: true });
    expect(s.screen).toBe("orbit");
    expect(s.mock).toBe(true);
    expect(s.goal).toBe("get a brand deal");
  });

  it("ignores an event whose seq it has already seen", () => {
    const s1 = run(orbit(), ev(started()), ev({ seq: 1, t: 1, type: "step.progress", step: "orbit", message: "first" }));
    const s2 = run(s1, ev({ seq: 1, t: 1, type: "step.progress", step: "orbit", message: "again" }),
      ev({ seq: 0, t: 0, type: "run.started", runId: "r_other", replay: false, phase: 1 }));
    expect(s2).toBe(s1);
    expect(s1.feed.map(l => l.message)).toEqual(["first"]);
    expect(s1.runId).toBe("r_1");
    expect(s1.lastSeq).toBe(1);
  });

  it("the first target becomes the focus", () => {
    const s = run(orbit(), ev(started()), ev(target));
    expect(s.focusD).toBe("maya");
    expect(s.targets).toHaveLength(1);
    expect(s.people.maya.name).toBe("Maya Lee");
  });

  it("person.near: an org entry upgrades to linked, never back", () => {
    const priya = person("priya", "Priya Shah", { org: "Glow Recipe" });
    const edge = { id: "e1", from: "maya", to: "priya", relation: "collaborated" as const, evidenceUrl: "https://www.panel.example/a",
      evidenceQuote: "a quote long enough", evidenceVia: "page" as const, pageDate: "unknown", confidence: .8, foundVia: [] };
    const s = run(orbit(), ev(started()), ev(target),
      ev({ seq: 2, t: 2, type: "person.near", dId: "maya", ring: "org", person: priya, orgEvidence: { url: "https://glow.example/about", quote: "q" } }),
      ev({ seq: 3, t: 3, type: "person.near", dId: "maya", ring: "linked", person: priya, edge }),
      ev({ seq: 4, t: 4, type: "person.near", dId: "maya", ring: "org", person: priya }));
    expect(s.near.maya).toEqual([{ personId: "priya", ring: "linked" }]);
    expect(s.edges.e1).toEqual(edge);
    expect(s.people.priya.orgEvidence).toEqual({ url: "https://glow.example/about", quote: "q" });
    expect(s.feed.map(l => [l.kind, l.domain])).toEqual([["edge", "glow.example"], ["edge", "panel.example"], ["edge", "glow.example"]]);
  });

  it("a merge remaps knows, near, suggested and focus", () => {
    let s = run(orbit(), ev(started()), ev(target),
      ev({ seq: 2, t: 2, type: "person.near", dId: "maya", ring: "org", person: person("jp", "J. Park") }),
      ev({ seq: 3, t: 3, type: "person.near", dId: "maya", ring: "linked", person: person("jordan", "Jordan Park") }),
      ev({ seq: 4, t: 4, type: "person.suggested", personId: "jp", dId: "maya", edgeId: "e_a1" }));
    s = run(s, { type: "know", know: { personId: "jp", closeness: 3, at: 10 } }, { type: "dismiss", personId: "jp" });
    s = run(s, ev({ seq: 5, t: 5, type: "people.merged", into: "jordan", from: ["jp"] }));
    expect(s.knows).toEqual({ jordan: { personId: "jordan", closeness: 3, at: 10 } });
    expect(s.near.maya).toEqual([{ personId: "jordan", ring: "linked" }]);
    expect(s.suggested).toEqual({ jordan: [{ dId: "maya", edgeId: "e_a1" }] });
    expect(s.dismissed).toEqual({ jordan: true });
    expect(s.people.jp).toBeUndefined();
    expect(s.focusD).toBe("maya");
  });

  it("a merge keeps the latest tap", () => {
    const s = run(orbit(), ev(started()),
      { type: "know", know: { personId: "a1", closeness: 3, at: 1 } },
      { type: "know", know: { personId: "a2", closeness: 2, at: 2 } },
      ev({ seq: 1, t: 1, type: "people.merged", into: "a1", from: ["a2"] }));
    expect(s.knows).toEqual({ a1: { personId: "a1", closeness: 2, at: 2 } });
  });

  it("path.ranked switches to Results and selects the first path", async () => {
    const p2 = await loadPhase(2);
    const ranked = p2.find(e => e.type === "path.ranked")!;
    const s = run(orbit(), ev(started()), { type: "findPaths" }, ev(ranked));
    expect(s.screen).toBe("results");
    expect(s.paths).toHaveLength(3);
    expect(s.selectedPathId).toBe("p_jordan_maya");
    expect(s.ranking).toBe(true);
    expect(run(s, ev({ seq: 999, t: 0, type: "run.completed" })).ranking).toBe(false);
  });

  it("a fatal error switches to Error; a recoverable one is a feed line", () => {
    const s1 = run(orbit(), ev(started()), ev({ seq: 1, t: 1, type: "error", step: "orbit", message: "one page failed", recoverable: true }));
    expect(s1.screen).toBe("orbit");
    expect(s1.errors).toEqual([{ step: "orbit", message: "one page failed" }]);
    expect(s1.feed.at(-1)).toMatchObject({ kind: "warn", message: "one page failed" });
    const s2 = run(s1, ev({ seq: 2, t: 2, type: "error", message: "401 from the model", recoverable: false }));
    expect(s2.screen).toBe("error");
    expect(s2.fatal).toBe("401 from the model");
  });

  it("know / unknow / backToOrbit / reset", () => {
    const k = { personId: "x", closeness: 2 as const, at: 1 };
    let s = run(orbit({ ...initial, mock: true }), { type: "know", know: k });
    expect(s.knows).toEqual({ x: k });
    s = run(s, { type: "unknow", personId: "x" }, { type: "backToOrbit" });
    expect(s.knows).toEqual({});
    expect(s.screen).toBe("orbit");
    s = run(s, { type: "reset" });
    expect(s).toEqual({ ...initial, mock: true });
  });

  it("messages are keyed by path and style, and can be edited", () => {
    const m = { toD: "hi", talkingPoints: { withB: [], withD: [] }, style: "generic" as const };
    const s = run(orbit(), { type: "messages", pathId: "p1", messages: m },
      { type: "editMessage", pathId: "p1", style: "generic", field: "toD", value: "hello" });
    expect(Object.keys(s.messages)).toEqual(["p1#generic"]);
    expect(s.messages[msgKey("p1", "generic")].toD).toBe("hello");
  });

  it("the feed is capped at 200 lines", () => {
    let feed = initial.feed;
    for (let i = 0; i < 250; i++) feed = push(feed, { seq: i, step: "orbit", message: String(i), kind: "info" });
    expect(feed).toHaveLength(FEED_CAP);
    expect(feed[0].seq).toBe(50);
  });

  it("the whole mock run: phase 1 fills the orbit, phase 2 gives 3 paths with messages", async () => {
    const [p1, p2] = [await loadPhase(1), await loadPhase(2)];
    let s = orbit({ ...initial, mock: true });
    for (const e of p1) s = reducer(s, ev(e));
    expect(s.screen).toBe("orbit");
    expect(s.runId).toBe("r_demo");
    expect(s.targets).toHaveLength(3);
    expect(s.researchDone).toBe(true);
    expect(Object.values(s.near).flat().length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(s.suggested).length).toBeGreaterThan(0);
    s = reducer(s, { type: "findPaths" });
    for (const e of p2) s = reducer(s, ev(e));
    expect(s.screen).toBe("results");
    expect(s.ranking).toBe(false);
    expect(s.paths.map(p => Math.round(p.score * 100) / 100)).toEqual([0.86, 0.62, 0.33]);
    expect(s.paths.every(p => s.messages[p.id]?.toD)).toBe(true);
  });
});

describe("reducer additions (#19, #20)", () => {
  const aEdge = { id: "e_a1", from: "a", to: "jordan", relation: "collaborated" as const, evidenceUrl: "https://a.example/p",
    evidenceQuote: "Kay Brooks and Jordan Park filmed a collab", evidenceVia: "page" as const, pageDate: "2025-01-01", confidence: 0.8, foundVia: [] };

  it("person.suggested stores the A-side receipt edge when it comes with one", () => {
    const s = run(orbit(), ev(started()), ev(target),
      ev({ seq: 2, t: 2, type: "person.suggested", personId: "jordan", dId: "maya", edgeId: "e_a1", edge: aEdge }));
    expect(s.suggested.jordan).toEqual([{ dId: "maya", edgeId: "e_a1" }]);
    expect(s.edges.e_a1).toEqual(aEdge);
  });

  it("person.suggested without an edge leaves edges alone", () => {
    const s0 = run(orbit(), ev(started()), ev(target));
    const s = run(s0, ev({ seq: 2, t: 2, type: "person.suggested", personId: "jordan", dId: "maya", edgeId: "e_a1" }));
    expect(s.edges).toBe(s0.edges);
  });

  it("know keeps the voice note", () => {
    const s = run(orbit(), { type: "know", know: { personId: "jordan", closeness: 3, voiceNote: "two collabs", at: 1 } });
    expect(s.knows.jordan.voiceNote).toBe("two collabs");
  });

  it("showResults returns to Results only when there is something to show", () => {
    const s0 = orbit();
    expect(run(s0, { type: "showResults" })).toBe(s0);
    const withFallback = { ...s0, ranking: true, fallback: { dId: "maya", steps: [] } };
    expect(run(withFallback, { type: "showResults" })).toMatchObject({ screen: "results", ranking: false });
  });
});

describe("fromSnapshot", () => {
  it("restores the orbit for a run that's still researching", () => {
    const snap = { ...emptySnapshot({ name: "Kay", links: [] }, "get a brand deal"), id: "r_9", status: "researching" as const,
      knows: { x: { personId: "x", closeness: 3 as const, at: 1 } }, dismissed: ["y"], stepTimings: { profile: 900 } };
    const s = fromSnapshot(snap, true);
    expect(s).toMatchObject({ screen: "orbit", runId: "r_9", mock: true, goal: "get a brand deal", researchDone: false, lastSeq: -1 });
    expect(s.knows.x.closeness).toBe(3);
    expect(s.dismissed).toEqual({ y: true });
    expect(s.steps.profile).toEqual({ status: "done", ms: 900 });
  });

  it("restores Results for a completed run with paths, and Error for a failed one", () => {
    const base = { ...emptySnapshot({ name: "Kay", links: [] }, "get a brand deal"), id: "r_9" };
    expect(fromSnapshot({ ...base, status: "completed", paths: [] }).screen).toBe("results");
    expect(fromSnapshot({ ...base, status: "ready" }).screen).toBe("orbit");
    expect(fromSnapshot({ ...base, status: "ready" }).researchDone).toBe(true);
    expect(fromSnapshot({ ...base, status: "failed" }).screen).toBe("error");
    expect(reducer({ ...initial, mock: true }, { type: "hydrate", snapshot: { ...base, status: "ranking" } })).toMatchObject({ mock: true, ranking: true });
  });
});

describe("boost (#29 #31 #30)", () => {
  it("applies a booster reply's people and tap without moving lastSeq", () => {
    const s1 = run(orbit(), ev(started()), ev(target));
    const sam = person("sam-ortiz@glow-recipe", "Sam Ortiz", { org: "Glow Recipe", orgEvidence: { url: "https://www.linkedin.com/in/sam", quote: "Sam Ortiz - Glow Recipe | LinkedIn" } });
    const s2 = reducer(s1, { type: "boost", events: [{ type: "person.near", dId: "maya", ring: "org", person: sam, orgEvidence: sam.orgEvidence }],
      know: { personId: sam.id, closeness: 2, at: 1 } });
    expect(s2.lastSeq).toBe(s1.lastSeq);
    expect(s2.near.maya).toEqual([{ personId: sam.id, ring: "org" }]);
    expect(s2.people[sam.id].orgEvidence).toEqual(sam.orgEvidence);
    expect(s2.knows[sam.id].closeness).toBe(2);
    // The stream's next event still applies.
    expect(run(s2, ev({ seq: 2, t: 2, type: "step.progress", step: "orbit", message: "next" })).lastSeq).toBe(2);
  });
});
