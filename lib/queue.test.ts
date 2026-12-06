import { describe, expect, it } from "vitest";
import { createQueue, type OrbitWork } from "./queue";

const tick = () => new Promise(r => setTimeout(r, 5));

describe("orbit queue", () => {
  it("runs higher priority first, keeping push order for equal priorities", async () => {
    const q = createQueue({ concurrency: 1, caps: {} });
    const order: string[] = [];
    const w = (name: string, priority: number): OrbitWork => ({ priority, kind: "wave", run: async () => { order.push(name); await tick(); } });
    q.push(w("d3", 70)); q.push(w("d1-a", 100)); q.push(w("aside", 90)); q.push(w("d1-b", 100)); q.push(w("hooks", 10));
    await q.idle();
    expect(order).toEqual(["d1-a", "d1-b", "aside", "d3", "hooks"]);
  });

  it("work pushed by work runs before idle resolves", async () => {
    const q = createQueue({ concurrency: 2, caps: {} });
    const seen: number[] = [];
    q.push({ priority: 1, kind: "wave", run: async () => { await tick(); q.push({ priority: 1, kind: "lead", run: async () => { seen.push(2); } }); seen.push(1); } });
    await q.idle();
    expect(seen).toEqual([1, 2]);
  });

  it("keeps page caps, with a reserve", () => {
    const q = createQueue({ concurrency: 1, caps: { d1: 10, aside: 8 } });
    let wave = 0;
    while (q.takePage("d1", 3)) wave++;
    expect(wave).toBe(7);
    expect(q.pagesLeft("d1")).toBe(3);
    let lead = 0;
    while (q.takePage("d1")) lead++;
    expect(lead).toBe(3);
    expect(q.pagesLeft("d1")).toBe(0);
    expect(q.pagesLeft("aside")).toBe(8);
    expect(q.takePage("unknown")).toBe(false);
  });

  it("grant adds pages to one key's budget (the orbit top-up, D58)", () => {
    const q = createQueue({ concurrency: 1, caps: { d1: 2 } });
    while (q.takePage("d1")) { /* use the cap */ }
    expect(q.pagesLeft("d1")).toBe(0);
    q.grant("d1", 6);
    expect(q.pagesLeft("d1")).toBe(6);
    expect(q.takePage("d1", 3)).toBe(true);
    expect(q.pagesLeft("d2")).toBe(0);
  });

  it("keepOnly drops waiting work that fails the test and refuses it from then on", async () => {
    const q = createQueue({ concurrency: 1, caps: {} });
    const ran: string[] = [];
    const w = (name: string, dId?: string): OrbitWork => ({ priority: 1, kind: "wave", dId, run: async () => { ran.push(name); await tick(); } });
    q.push(w("first", "d1")); q.push(w("d2-a", "d2")); q.push(w("d1-a", "d1"));
    await Promise.resolve();
    q.keepOnly(x => x.dId === "d1");
    q.push(w("d2-b", "d2")); q.push(w("d1-b", "d1"));
    await q.idle();
    expect(ran).toEqual(["first", "d1-a", "d1-b"]);
  });

  it("stop drops waiting work; a fatal error stops the queue and is reported", async () => {
    const q = createQueue({ concurrency: 1, caps: {}, isFatal: e => (e as { fatal?: boolean }).fatal === true });
    const ran: string[] = [];
    q.push({ priority: 2, kind: "wave", run: async () => { ran.push("boom"); throw Object.assign(new Error("401"), { fatal: true }); } });
    q.push({ priority: 1, kind: "wave", run: async () => { ran.push("never"); } });
    await q.idle();
    expect(ran).toEqual(["boom"]);
    expect(q.stopped()).toBe(true);
    expect((q.fatal() as Error).message).toBe("401");
    q.push({ priority: 9, kind: "wave", run: async () => { ran.push("after stop"); } });
    await q.idle();
    expect(ran).toEqual(["boom"]);
  });

  it("an ordinary error in one item doesn't stop the rest", async () => {
    const q = createQueue({ concurrency: 1, caps: {}, isFatal: () => false });
    const ran: string[] = [];
    q.push({ priority: 2, kind: "wave", run: async () => { throw new Error("page broke"); } });
    q.push({ priority: 1, kind: "wave", run: async () => { ran.push("next"); } });
    await q.idle();
    expect(ran).toEqual(["next"]);
    expect(q.fatal()).toBeUndefined();
  });

  it("idle waits for work pushed in the same tick, and for pages pushed after a search resolves", async () => {
    const q = createQueue({ concurrency: 2, caps: {} });
    const seen: string[] = [];
    // A search whose results arrive in a later microtask, each result pushed as more work: the
    // queue must not look idle between the search settling and its pages being queued.
    q.push({ priority: 1, kind: "wave", run: async () => {
      const results = await Promise.resolve(["p1", "p2"]);
      for (const r of results) q.push({ priority: 1, kind: "wave", run: async () => { await Promise.resolve(); seen.push(r); } });
    } });
    let idle = false;
    const p = q.idle().then(() => { idle = true; });
    expect(idle).toBe(false);
    await p;
    expect(seen).toEqual(["p1", "p2"]);
    expect(q.running()).toBe(0);
  });

  it("after stop, idle still waits for work already running", async () => {
    const q = createQueue({ concurrency: 1, caps: {} });
    let release!: () => void;
    const gate = new Promise<void>(r => { release = r; });
    let finished = false;
    q.push({ priority: 1, kind: "wave", run: async () => { await gate; finished = true; } });
    q.push({ priority: 1, kind: "wave", run: async () => { throw new Error("dropped by stop"); } });
    await tick();
    let idle = false;
    const p = q.idle().then(() => { idle = true; });
    q.stop();
    await tick();
    expect(idle).toBe(false);
    release();
    await p;
    expect(finished).toBe(true);
  });
});
