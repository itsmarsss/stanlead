// Replay, pinning and demo links (#23) on the fake world: a completed run replays with zero
// network calls; the same taps replay phase 2, other taps run it live; the routes pin and look up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initial, reducer } from "../app/state";
import { GET as demoGET } from "../app/api/demo/[label]/route";
import { POST as pinPOST } from "../app/api/run/[id]/pin/route";
import { DEMO_TAPS, GOAL, PROFILE, world } from "../eval/fixtures/research/world";
import { db, events as storedEvents, findLatestCompleted, loadSnapshot, pinRun, saveSnapshot } from "./db";
import type { RunEvent } from "./events";
import { registry, type RunHandle } from "./registry";
import { MAX_GAP_MS, copyResearch, tapsMatch } from "./replay";
import { applyKnow, createRun, phase2, startOrReplay } from "./runner";
import { RunEventSchema } from "./schemas";
import { targetSources } from "./steps/8-fallback";
import type { RunSnapshot } from "./types";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";

const of = <T extends RunEvent["type"]>(evs: RunEvent[], t: T) => evs.filter((e): e is Extract<RunEvent, { type: T }> => e.type === t);
const idOf = (h: RunHandle, name: string) => Object.values(h.snap.people).find(p => p.name === name)!.id;
const tap = (h: RunHandle, taps = DEMO_TAPS) => {
  for (const [name, t] of Object.entries(taps)) expect(applyKnow(h, { personId: idOf(h, name), ...t })).toEqual({ ok: true });
};
const params = <T>(p: T) => ({ params: Promise.resolve(p) });

// MEMORY=0: the source run's taps would otherwise glow in the replay (D40, covered in lib/memory.test.ts).
beforeEach(() => { stubKeys(); vi.stubEnv("REPLAY_SPEED", "0.01"); vi.stubEnv("MEMORY", "0"); });
afterEach(() => { resetNet(); registry.clear(); db().exec("DELETE FROM runs; DELETE FROM run_events;"); });

// A completed live run with the demo taps, like the one scripts/record-demo.ts pins.
async function liveRun() {
  fakeNet(world);
  const h = createRun(PROFILE, GOAL);
  await h.phase1Done;
  tap(h);
  await phase2(h);
  expect(h.snap.status).toBe("completed");
  return h;
}

describe("replay", () => {
  it("a run with only a link reads A's name, and its replay has the same name (D48)", async () => {
    fakeNet(world);
    const src = createRun({ links: PROFILE.links }, GOAL);
    expect(src.snap.people.a!.name).toBe("You");
    await src.phase1Done;
    expect(src.snap.profile.name).toBe("Kay Brooks");
    expect(src.snap.people.a!.name).toBe("Kay Brooks");
    tap(src);
    await phase2(src);
    expect(src.snap.status).toBe("completed");
    fakeNet(world);
    const h = (await startOrReplay({ profile: { links: PROFILE.links }, goal: GOAL }))!;
    expect(h.snap.sourceRunId).toBe(src.snap.id);
    await h.phase1Done;
    expect(h.snap.profile.name).toBe("Kay Brooks");
    expect(h.snap.people.a!.name).toBe("Kay Brooks");
  });

  it("auto mode replays a completed run: phase 1 and the same taps' phase 2, with zero network calls", async () => {
    const src = await liveRun();
    const net = fakeNet(world);
    const h = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    expect(h.snap.id).not.toBe(src.snap.id);
    expect(h.snap.sourceRunId).toBe(src.snap.id);
    await h.phase1Done;
    expect(h.events[0]).toMatchObject({ type: "run.started", replay: true, phase: 1, runId: h.snap.id });
    expect(of(h.events, "debug")).toEqual([]);
    const strip = (evs: RunEvent[]) => evs.filter(e => e.type !== "debug" && e.type !== "run.started" && e.type !== "stats").map(({ seq: _s, t: _t, ...e }) => e);
    expect(strip(h.events)).toEqual(strip(storedEvents(src.snap.id, 1)).map(e => e.type === "research.done" ? { ...e, stats: src.snap.stats } : e));
    expect(h.snap.status).toBe("ready");
    expect(h.snap.knows).toEqual({});                     // taps are the presenter's, live
    expect(h.snap.edges).toEqual(src.snap.edges);

    tap(h);
    const start = h.events.length;
    await phase2(h);
    const p2 = h.events.slice(start);
    expect(p2[0]).toMatchObject({ type: "run.started", replay: true, phase: 2 });
    expect(p2.at(-1)!.type).toBe("run.completed");
    expect(JSON.stringify(of(p2, "path.ranked")[0].paths)).toEqual(JSON.stringify(src.snap.paths));
    expect(of(p2, "messages.ready")).toHaveLength(3);
    expect(net.all).toEqual([]);                          // zero network calls
    for (const e of h.events) expect(RunEventSchema.safeParse(e).success).toBe(true);
    expect(h.events.map(e => e.seq)).toEqual(h.events.map((_, i) => i));
    expect(h.snap.status).toBe("completed");
    expect(JSON.parse(JSON.stringify([h.snap.paths, h.snap.messages]))).toEqual(JSON.parse(JSON.stringify([src.snap.paths, src.snap.messages])));
    expect(loadSnapshot(src.snap.id)?.sourceRunId).toBeUndefined();   // the source is untouched

    const ui = h.events.reduce((s, e) => reducer(s, { type: "event", event: e }), initial);
    expect(ui.screen).toBe("results");
    expect(ui.replay).toBe(true);
    expect(ui.paths.map(p => p.id)).toEqual(src.snap.paths!.map(p => p.id));
    for (const p of ui.paths) expect(ui.messages[p.id]?.toD).toBeTruthy();
  });

  it("different taps run phase 2 live, from the cache", async () => {
    await liveRun();
    const h = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    await h.phase1Done;
    tap(h, { "Jordan Park": { closeness: 3 } });
    const net = fakeNet(world);
    const start = h.events.length;
    await phase2(h);
    const p2 = h.events.slice(start);
    expect(p2[0]).toMatchObject({ type: "run.started", replay: false, phase: 2 });
    expect(of(p2, "path.ranked")[0].paths.map(p => p.nodes[1])).toEqual([idOf(h, "Jordan Park")]);
    expect(of(p2, "messages.ready")).toHaveLength(1);
    expect(net.queries).toEqual([]);                      // hooks came with the copied research state
  });

  it("Find my path mid-replay stops re-emitting and still has every person to rank", async () => {
    const src = await liveRun();
    vi.stubEnv("REPLAY_SPEED", "100");                    // every gap is the 1.5 s cap
    const { resetEnvForTests } = await import("./env");
    resetEnvForTests();
    const h = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    await new Promise(r => setTimeout(r, 50));
    tap(h);                                               // chips seen in the source are tappable at once
    const t0 = Date.now();
    await phase2(h);
    // Stopping at once means well under the many 1.5 s gaps a full replay would take; the
    // margin is wide because this is wall-clock and the suite runs under load.
    expect(Date.now() - t0).toBeLessThan(MAX_GAP_MS * 3 + 1000);   // still well under a full replay
    expect(of(h.events, "research.done")).toHaveLength(1);
    expect(h.snap.edges).toEqual(src.snap.edges);
    expect(of(h.events, "path.ranked")[0].paths).toHaveLength(3);
  });

  it("live mode never replays; replay mode 404s with nothing cached; replays aren't sources", async () => {
    const src = await liveRun();
    fakeNet(world);
    const live = (await startOrReplay({ profile: PROFILE, goal: GOAL, mode: "live" }))!;
    expect(live.snap.sourceRunId).toBeUndefined();
    await live.phase1Done;
    expect(await startOrReplay({ profile: PROFILE, goal: "a goal nobody ran", mode: "replay" })).toBeNull();
    const rep = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    await rep.phase1Done;
    tap(rep);
    await phase2(rep);
    expect(rep.snap.status).toBe("completed");
    expect(findLatestCompleted(src.snap.runKey)?.id).toBe(src.snap.id);
  });

  it("a replay of a run with no candidates keeps the pages step 3 read, so the plan isn't the note", async () => {
    const src = await liveRun();
    const snap = loadSnapshot(src.snap.id)!;
    const read = [{ url: "https://list.example/agencies", quote: "Top agencies" }, { url: "https://blog.example/pick", quote: "How to pick", date: "2026-10-02" }];
    saveSnapshot({ ...snap, targets: [], searchSources: read });
    const h = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    expect(h.snap.sourceRunId).toBe(src.snap.id);
    await h.phase1Done;
    expect(h.snap.targets).toEqual([]);
    expect(h.snap.searchSources).toEqual(read);
    expect(targetSources(h.snap, "")).toEqual(read);      // earn-a-link plan sources, not NO_SOURCES_NOTE
  });

  it("copyResearch copies every phase-1 field and only the documented exclusions stay the run's own", () => {
    // Every RunSnapshot key, so a new field fails typecheck until it is classified here.
    const FIELDS: Record<keyof RunSnapshot, "copy" | "own"> = {
      id: "own", runKey: "own", status: "own", sourceRunId: "own", createdAt: "own", profile: "own", goal: "own",
      knows: "own", dismissed: "own", parsedNotes: "own", focusD: "own", paths: "own", messages: "own", fallback: "own",
      connections: "own",                                 // A's upload to this run
      ownerKey: "own",                                    // replay uses its own owner (D40)
      partial: "own",                                     // phase 2's, not research
      knowsGiven: "own",                                  // this run's request (D49)
      knowsUnmatched: "own",                              // recomputed by the runner after a replay (D49)
      normalized: "copy", spec: "copy", targets: "copy", people: "copy", edges: "copy", near: "copy", aLinked: "copy",
      suggested: "copy", hooks: "copy", stats: "copy", stepTimings: "copy", rejected: "copy", retriedTargets: "copy",
      searchSources: "copy", places: "copy",
      deeper: "copy",                                     // the go-deeper pass is research (D50)
      seen: "copy",                                       // unverified names are research too (D60)
    };
    const mk = (side: string) => Object.fromEntries(Object.keys(FIELDS).map(k => [k, { [side]: k }])) as unknown as RunSnapshot;
    const src = mk("src"), dst = mk("dst");
    src.normalized = { aboutA: "a", goal: { intent: "i" } as never, aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: ["s"],
      styleCard: { src: "card" } as never, styleSampleSources: [{ src: "ss" }] as never, offers: [{ src: "offer" }] as never, audience: "aud" };
    src.targets = [{ src: "t", weak: true }] as never;
    src.suggested = { p1: [{ dId: "d1", edgeId: "e_src" }] };
    dst.suggested = {};
    src.stepTimings = { profile: 1, spec: 2, targets: 3, orbit: 4, rank: 5 };
    dst.stepTimings = { rank: 9 };
    const before = structuredClone(dst);
    copyResearch(dst, src);
    for (const [k, how] of Object.entries(FIELDS) as [keyof RunSnapshot, "copy" | "own"][]) {
      const want = how === "own" ? before[k]
        : k === "people" ? { ...before.people, ...src.people }
        : k === "stepTimings" ? { profile: 1, spec: 2, targets: 3, orbit: 4 }
        : src[k];
      expect(dst[k], k).toEqual(want);
    }
    expect(dst.normalized).not.toBe(src.normalized);    // a clone, not shared
    expect(dst.targets[0].weak).toBe(true);
  });

  it("tap matching compares {personId, closeness} sets, not notes or order", () => {
    const k = (personId: string, closeness: 1 | 2 | 3, voiceNote?: string) => ({ personId, closeness, voiceNote, at: Math.random() });
    expect(tapsMatch({ x: k("x", 3, "a"), y: k("y", 2) }, { y: k("y", 2), x: k("x", 3, "b") })).toBe(true);
    expect(tapsMatch({ x: k("x", 3) }, { x: k("x", 2) })).toBe(false);
    expect(tapsMatch({ x: k("x", 3) }, {})).toBe(false);
  });
});

describe("pinning and demo links", () => {
  it("pins a completed run, serves its profile and goal, and 404s unknown labels", async () => {
    const src = await liveRun();
    const pin = (id: string, label: unknown) => pinPOST(new Request("http://x/pin", { method: "POST", body: JSON.stringify({ label }) }), params({ id }));
    expect((await pin("r_nope", "demo")).status).toBe(404);
    expect((await pin(src.snap.id, "Not A Label!")).status).toBe(400);
    expect((await pin(src.snap.id, "demo")).status).toBe(200);
    const res = await demoGET(new Request("http://x/api/demo/demo"), params({ label: "demo" }));
    // knows: the names tapped on the pinned run, so a filled-in submit replays it.
    expect(await res.json()).toEqual({ profile: PROFILE, goal: GOAL, knows: ["Jordan Park", "Sam Okafor", "Priya Shah"] });
    const missing = await demoGET(new Request("http://x/api/demo/nope"), params({ label: "nope" }));
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "No pinned demo with that label" });
  });

  it("only a completed live run can be pinned; a pinned run wins for its key", async () => {
    const older = await liveRun();
    await new Promise(r => setTimeout(r, 5));
    const newer = await liveRun();
    expect(findLatestCompleted(older.snap.runKey)?.id).toBe(newer.snap.id);
    pinRun(older.snap.id, "demo");
    expect(findLatestCompleted(older.snap.runKey)).toEqual({ id: older.snap.id, pinned: true });
    const rep = (await startOrReplay({ profile: PROFILE, goal: GOAL }))!;
    expect(rep.snap.sourceRunId).toBe(older.snap.id);
    const res = await pinPOST(new Request("http://x", { method: "POST", body: JSON.stringify({ label: "demo" }) }), params({ id: rep.snap.id }));
    expect(res.status).toBe(409);                         // still replaying, and a replay besides
  });
});
