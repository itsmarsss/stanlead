// A whole run end to end through the runner with the real steps (#11-#17): phase 1, taps while
// it streams, Find my path, ranked paths, messages, run.completed; and the no-path case ending
// with the earn-a-link plan. All on the hand-written world behind a fake network.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initial, reducer } from "../../app/state";
import { DEMO_TAPS, GOAL, PROFILE, URL, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { registry, type RunHandle } from "../registry";
import { applyKnow, createRun, phase2 } from "../runner";
import { RunEventSchema } from "../schemas";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";

const of = <T extends RunEvent["type"]>(evs: RunEvent[], t: T) => evs.filter((e): e is Extract<RunEvent, { type: T }> => e.type === t);
const types = (evs: RunEvent[]) => evs.map(e => e.type).filter(t => t !== "debug" && t !== "stats");
const idOf = (h: RunHandle, name: string) => Object.values(h.snap.people).find(p => p.name === name)!.id;

beforeEach(() => stubKeys());
afterEach(() => { resetNet(); registry.clear(); });

// Taps people as their chips arrive, like the presenter does during phase 1.
function tapWhileStreaming(h: RunHandle, taps: Record<string, { closeness: 1 | 2 | 3; voiceNote?: string }>) {
  const done = new Set<string>();
  h.subscribe(-1, e => {
    if (e.type !== "person.near" || done.has(e.person.name) || !taps[e.person.name]) return;
    done.add(e.person.name);
    expect(applyKnow(h, { personId: e.person.id, ...taps[e.person.name] })).toEqual({ ok: true });
  });
  return done;
}

describe("a full run: phase 1 → taps → phase 2", () => {
  it("ranks the tapped paths, writes messages and completes, in the order the UI expects", async () => {
    const net = fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    const tapped = tapWhileStreaming(h, DEMO_TAPS);
    await h.phase1Done;
    expect([...tapped].sort()).toEqual(Object.keys(DEMO_TAPS).sort());
    const maya = idOf(h, "Maya Lee"), dev = idOf(h, "Dev Rao"), jordan = idOf(h, "Jordan Park");
    // Hooks were prefetched inside the orbit queue; the made-up "Milan" quote didn't pass.
    expect(h.snap.hooks[maya].map(x => x.url)).toEqual([URL.mayaFund, URL.mayaPodcast]);
    expect(h.snap.hooks[dev].map(x => x.url)).toEqual([URL.devBlog]);
    // The voice note was parsed in the background, straight after the tap.
    await new Promise(r => setTimeout(r, 0));
    expect(h.snap.parsedNotes[jordan]).toMatchObject({ lastContact: "recent", willingToAsk: true });

    const before = { queries: net.queries.length, llm: net.llm.length, start: h.events.length };
    await phase2(h);
    const evs = h.events;
    for (const e of evs) expect(RunEventSchema.safeParse(e).success, JSON.stringify(e)).toBe(true);
    expect(evs.map(e => e.seq)).toEqual(evs.map((_, i) => i));
    expect(of(evs, "error")).toEqual([]);

    const p2 = evs.slice(before.start);
    const t = types(p2);
    expect(t[0]).toBe("run.started");
    expect(t.at(-1)).toBe("run.completed");
    expect(of(p2, "step.started").map(e => e.step)).toEqual(["notes", "rank", "messages", "fallback"]);
    expect(t.indexOf("path.ranked")).toBeLessThan(t.indexOf("messages.ready"));
    expect(t.lastIndexOf("messages.ready")).toBeLessThan(t.indexOf("run.completed"));
    expect(t).not.toContain("fallback.ready");

    // The worked example's shape: direct beats direct-with-a-weaker-tap beats company.
    const ranked = of(p2, "path.ranked")[0];
    expect(ranked.paths.map(p => [p.kind, p.nodes, Number(p.score.toFixed(2))])).toEqual([
      ["direct", ["a", jordan, maya], 0.75],
      ["direct", ["a", idOf(h, "Sam Okafor"), dev], 0.62],
      ["company", ["a", idOf(h, "Priya Shah"), maya], 0.33],
    ]);
    expect(ranked.paths[0].why).toBe("Jordan Park and Maya Lee have 2 public collaborated records together.");   // the model's, not the template
    for (const p of ranked.paths) {
      expect(p.why.length).toBeGreaterThan(10);
      for (const id of p.nodes) expect(ranked.people[id]).toBeDefined();
    }
    expect(ranked.paths[2].orgEvidence?.url).toBe(URL.team);
    expect(Object.keys(ranked.people).sort()).toEqual([...new Set(ranked.paths.flatMap(p => p.nodes))].sort());

    // Messages: one per path, your voice, real hook links only, no unknown names.
    const ready = of(p2, "messages.ready");
    expect(ready.map(e => e.pathId).sort()).toEqual(ranked.paths.map(p => p.id).sort());
    for (const r of ready) {
      expect(r.messages.style).toBe("mine");
      expect(r.flagged).toBeUndefined();
      expect(r.messages.toB).toBeTruthy();
      expect(r.messages.talkingPoints.withB).toHaveLength(3);
      expect(r.messages.talkingPoints.withD).toHaveLength(3);
      expect(r.messages.talkingPoints.withD.map(x => x.url).filter(Boolean).every(u => [URL.mayaFund, URL.devBlog].includes(u!))).toBe(true);
      expect(h.snap.messages[r.pathId]).toEqual(r.messages);
    }
    expect(ready.find(r => r.pathId === ranked.paths[0].id)!.messages.talkingPoints.withD[0].url).toBe(URL.mayaFund);
    // Your voice: the writing sample went into the prompt; the made-up one never did.
    const writes = net.llm.slice(before.llm).filter(x => x.prompt.startsWith("You write warm-introduction"));
    expect(writes).toHaveLength(3);
    expect(writes.every(x => x.prompt.includes("Every Sunday I test one new serum"))).toBe(true);
    expect(writes.some(x => x.prompt.includes("Dior"))).toBe(false);
    // The company path's toB prompt forbids claiming a personal link.
    expect(writes.find(x => x.prompt.includes("Priya Shah ("))!.prompt).toContain("must NOT claim or imply that B knows D personally");

    // Phase 2 reused the prefetched hooks and made no fallback call.
    expect(net.queries.length).toBe(before.queries);
    expect(net.llm.slice(before.llm).some(x => x.prompt.includes("There is no warm path yet."))).toBe(false);
    expect(h.snap.status).toBe("completed");

    // The reducer lands on Results with the real paths and messages.
    const ui = evs.reduce((s, e) => reducer(s, { type: "event", event: e }), initial);
    expect(ui.screen).toBe("results");
    expect(ui.paths.map(p => p.id)).toEqual(ranked.paths.map(p => p.id));
    expect(ui.selectedPathId).toBe(ranked.paths[0].id);
    for (const p of ranked.paths) expect(ui.messages[p.id]?.toD).toBeTruthy();
    expect(ui.ranking).toBe(false);
  });

  it("with no taps, Find my path gives path.ranked [] then an earn-a-link plan on the target's hooks", async () => {
    fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    const start = h.events.length;
    await phase2(h);
    const p2 = h.events.slice(start);
    for (const e of p2) expect(RunEventSchema.safeParse(e).success).toBe(true);
    const t = types(p2);
    expect(t.indexOf("path.ranked")).toBeLessThan(t.indexOf("fallback.ready"));
    expect(t.at(-1)).toBe("run.completed");
    expect(of(p2, "path.ranked")[0]).toMatchObject({ paths: [], people: {} });
    expect(t).not.toContain("messages.ready");
    const f = of(p2, "fallback.ready")[0].fallback;
    expect(f.dId).toBe(idOf(h, "Maya Lee"));                     // D1, nothing focused
    expect(f.steps).toHaveLength(3);                             // the made-up url was dropped
    const hookUrls = h.snap.hooks[f.dId].map(x => x.url);
    for (const s of f.steps) expect(hookUrls).toContain(s.url);
    const ui = h.events.reduce((s, e) => reducer(s, { type: "event", event: e }), initial);
    expect(ui.fallback).toEqual(f);
  });

  it("the plan follows the focused target", async () => {
    fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    const dev = idOf(h, "Dev Rao");
    await phase2(h, { focusD: dev });
    expect(h.snap.fallback?.dId).toBe(dev);
    expect(h.snap.fallback?.steps.map(s => s.url)).toEqual([URL.devBlog, URL.devBlog, URL.devBlog]);
  });

  it("tapping a target itself gives a known path", async () => {
    fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    const dev = idOf(h, "Dev Rao");
    applyKnow(h, { personId: dev, closeness: 3 });
    await phase2(h);
    const ranked = of(h.events, "path.ranked")[0];
    expect(ranked.paths.map(p => [p.kind, p.nodes])).toEqual([["known", ["a", dev]]]);
    // The A-side page (Kay and Dev filmed together) is its receipt.
    expect(ranked.paths[0].edges.map(e => e.evidenceUrl)).toEqual([URL.podcast]);
    const m = of(h.events, "messages.ready")[0].messages;
    expect(m.toB).toBeUndefined();
    expect(m.forwardable).toBeUndefined();
    expect(m.talkingPoints.withB).toEqual([]);
  });
});
