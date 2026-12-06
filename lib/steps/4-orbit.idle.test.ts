// When the orbit step ends (05 § Step 4 → Budget): as soon as the queue is idle (nothing queued,
// nothing running, the lead round already pushed), never while work is pending, and at the
// 40 s budget at the latest. A fake clock proves the early finish needs no timer at all.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOAL, PAGES, PROFILE, URL, world } from "../../eval/fixtures/research/world";
import { extendableTimeout, timeoutSignal } from "../http";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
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

describe("step 4 · top-up for a thin target (D58)", () => {
  // Maya's wave finds far more pages than her 10-page cap, none naming anyone, and one page's
  // extraction hangs so the queue is still busy at the halfway point.
  const HOLD = "https://hold.example/maya";
  let n = 0;
  const thin: FakeWorld = {
    ...world,
    search: (q, d) => (/^"Maya Lee"|^"Glow Recipe"/.test(q)
      ? [...(n === 0 ? [{ url: HOLD, title: "Maya Lee at Glow Recipe" }] : []), ...Array.from({ length: 4 }, () => ({ url: `https://many.example/p${n++}`, title: "Glow Recipe" }))]
      : world.search!(q, d)),
    pages: new Proxy(PAGES, { get: (t, k: string) => t[k] ?? (/^https:\/\/(many|hold)\.example\//.test(k) ? htmlPage("Glow Recipe", ["Maya Lee of Glow Recipe wrote this long paragraph, and it names nobody else at all."]) : undefined) }),
  };
  const holdLlm = (url: string, body?: string) => (url.startsWith("https://openrouter.ai/") && body?.includes(HOLD) ? 3_600_000 : 0);
  const mayaPages = (net: { llm: { prompt: string }[] }) => new Set(net.llm.map(c => orbitKey(c.prompt)).filter(k => k?.focal === "Maya Lee").map(k => k!.url));

  async function start(extend: boolean) {
    n = 0;
    fakeNet(world);
    const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit", signal: new AbortController().signal });
    for (const s of [profile, spec, targets]) await s.run(ctx);
    const net = fakeNet(thin, holdLlm);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const budget = extendableTimeout(orbit.timeoutMs);
    const extended: number[] = [];
    const run = { ...ctx, signal: budget.signal, ...(extend ? { extend: (ms: number) => { extended.push(ms); budget.extend(ms); } } : {}) };
    const t0 = Date.now();
    let done = false, doneAt = 0;
    const p = orbit.run(run).finally(() => { done = true; doneAt = Date.now(); });
    return { net, events, p, t0, extended, isDone: () => done, took: () => doneAt - t0 };
  }

  it("at the halfway point gives a thin target 6 more pages, the turned-away results first, and 20 s more", async () => {
    const { net, events, p, extended, isDone, took } = await start(true);
    await vi.advanceTimersByTimeAsync(19_900);
    const before = mayaPages(net).size;
    expect(before).toBeLessThanOrEqual(10);
    expect(events.some(e => e.type === "step.progress" && e.message.startsWith("Looking harder"))).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(extended).toEqual([20_000]);
    expect(events.some(e => e.type === "step.progress" && e.message === "Looking harder around Maya Lee: nobody so far")).toBe(true);
    const debug = events.find(e => e.type === "debug" && e.detail.tag === "orbit:topup");
    expect(debug && debug.type === "debug" && debug.detail.note).toMatch(/^Maya Lee: 0 near, \+6 pages, \d+ turned away, \+20 s$/);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(isDone()).toBe(false);                 // past the usual 40 s: the top-up's time
    await vi.advanceTimersByTimeAsync(25_000);
    await p;
    expect(took()).toBeGreaterThan(orbit.timeoutMs);
    expect(took()).toBeLessThanOrEqual(orbit.timeoutMs + 20_000 + 1_000);
    expect(mayaPages(net).size).toBeGreaterThan(before);
    expect(mayaPages(net).size).toBeLessThanOrEqual(10 + 6);
  });

  it("without a way to extend the step (tests, the deeper pass) it adds pages but not time", async () => {
    const { p, extended, events, took } = await start(false);
    await vi.advanceTimersByTimeAsync(45_000);
    await p;
    expect(extended).toEqual([]);
    expect(took()).toBeLessThanOrEqual(orbit.timeoutMs + 1_000);
    expect(events.some(e => e.type === "step.progress" && e.message.startsWith("Looking harder around Maya Lee"))).toBe(true);
  });
});
