// When the orbit step ends (05 § Step 4 → Budget): as soon as the queue is idle (nothing queued,
// nothing running, the lead round already pushed), never while work is pending, and at the
// 40 s budget at the latest. A fake clock proves the early finish needs no timer at all.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOAL, PAGES, PROFILE, URL, world } from "../../eval/fixtures/research/world";
import { timeoutSignal } from "../http";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";

beforeEach(() => stubKeys());
afterEach(() => { vi.useRealTimers(); resetNet(); });

// Steps 1-3 on the full world with real timers, then the orbit on `w` with a fake clock and
// the runner's step signal (aborts at the 40 s budget, on the same fake clock).
async function orbitOn(w: FakeWorld, latency?: (url: string) => number) {
  fakeNet(world);
  const signal0 = new AbortController().signal;
  const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit", signal: signal0 });
  for (const s of [profile, spec, targets]) await s.run(ctx);
  const net = fakeNet(w, latency);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  const signal = timeoutSignal(orbit.timeoutMs);
  const run = { ...ctx, signal };
  const t0 = Date.now();
  let done = false;
  const p = orbit.run(run).finally(() => { done = true; });
  return { net, ctx: run, events, p, t0, isDone: () => done, signal };
}

// Lets promises and (real) I/O callbacks run without moving the fake clock.
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

describe("step 4 · orbit ends when research is done", () => {
  it("ends at once when the queue is idle: no timer fires, not partial", async () => {
    const empty: FakeWorld = { ...world, search: () => [] };
    const { net, p, t0, signal } = await orbitOn(empty);
    await p;
    expect(Date.now() - t0).toBe(0);              // the fake clock never moved: not the drain or the timeout
    expect(signal.aborted).toBe(false);           // so the runner reports it as complete, not partial
    expect(net.queries.length).toBeGreaterThan(0);
  });

  it("a first wave that finds pages runs the lead round before ending", async () => {
    const { net, p, t0, ctx, events } = await orbitOn(world);
    await p;
    expect(Date.now() - t0).toBe(0);              // not the halfway timer either
    expect(net.llm.some(c => c.prompt.startsWith("You are researching people connected to Maya Lee"))).toBe(true);
    expect(net.queries).toContain("Creator Week 2025 panel speakers");
    expect(net.pages).toContain(URL.speakers);
    expect(events.some(e => e.type === "step.progress" && e.message.startsWith("Following lead:"))).toBe(true);
    expect(ctx.snap.edges.length).toBeGreaterThan(0);
  });

  it("never ends while a page read is still pending", async () => {
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    const slow: FakeWorld = { ...world, pages: { ...PAGES, [URL.panels]: () => gate.then(() => new Response(PAGES[URL.panels], { status: 200, headers: { "content-type": "text/html" } })) } };
    const { net, p, isDone } = await orbitOn(slow);
    await flush();
    expect(net.pages).toContain(URL.panels);
    expect(isDone()).toBe(false);
    release();
    await p;
    // The page that came in late still fed the lead round.
    expect(net.queries).toContain("Creator Week 2025 panel speakers");
  });

  it("the 40 s budget still ends the step when model calls hang", async () => {
    // Every model call answers only after an hour (on the fake clock); searches and pages are quick.
    const { p, t0, isDone, signal } = await orbitOn(world, url => (url.startsWith("https://openrouter.ai/") ? 3_600_000 : 0));
    await vi.advanceTimersByTimeAsync(36_900);
    expect(isDone()).toBe(false);                 // work is pending and the drain hasn't started
    await vi.advanceTimersByTimeAsync(4_000);
    await p;
    expect(Date.now() - t0).toBeGreaterThanOrEqual(orbit.timeoutMs - 3_000);
    expect(Date.now() - t0).toBeLessThanOrEqual(orbit.timeoutMs + 1_000);
    expect(signal.aborted).toBe(true);            // the runner marks this one partial
  });
});
