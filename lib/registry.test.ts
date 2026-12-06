import { afterEach, describe, expect, it, vi } from "vitest";
import { RunHandle, getRun, registry, setEventSink, setRunLoader } from "./registry";
import { PING_MS, sseFrom } from "./sse";
import { emptySnapshot, makeTestCtx } from "./testing/ctx";
import { RunEventSchema } from "./schemas";
import type { RunEvent } from "./events";

const snap = () => emptySnapshot({ name: "Kay Brooks", links: [] }, "a skincare brand deal");

afterEach(() => { setEventSink(() => {}); setRunLoader(() => undefined); registry.clear(); });

describe("RunHandle", () => {
  it("stamps seq and t, persists through the sink, and catches up subscribers", () => {
    const sunk: [string, number, RunEvent][] = [];
    setEventSink((id, phase, ev) => sunk.push([id, phase, ev]));
    const h = new RunHandle(snap());
    h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 1 });
    h.emit({ type: "step.started", step: "profile", label: "Reading about you" });
    expect(h.lastSeq).toBe(1);
    expect(sunk.map(([, , e]) => e.seq)).toEqual([0, 1]);

    const late: number[] = [];
    const unsub = h.subscribe(0, e => late.push(e.seq));
    h.emit({ type: "run.completed" });
    unsub();
    h.emit({ type: "run.completed" });
    expect(late).toEqual([1, 2]);
    for (const e of h.events) expect(RunEventSchema.safeParse(e).success).toBe(true);
  });

  it("getRun uses the registry, then the injected loader", () => {
    const h = new RunHandle(snap());
    registry.set("r1", h);
    expect(getRun("r1")).toBe(h);
    expect(getRun("r2")).toBeUndefined();
    const loaded = new RunHandle({ ...snap(), id: "r2" });
    setRunLoader(id => (id === "r2" ? loaded : undefined));
    expect(getRun("r2")).toBe(loaded);
    expect(registry.get("r2")).toBe(loaded);
  });
});

describe("makeTestCtx", () => {
  it("collects progress and stats events against a real RunHandle", () => {
    const { ctx, events } = makeTestCtx({ goal: "podcast guest spot" }, { step: "targets" });
    expect(ctx.snap.people.a.id).toBe("a");
    ctx.progress("Found Maya Lee", "https://example.com/maya");
    ctx.bumpStats({ pagesRead: 2, people: 1 });
    ctx.bumpStats({ pagesRead: 1 });
    expect(events.map(e => e.type)).toEqual(["step.progress", "stats", "stats"]);
    expect(events[0]).toMatchObject({ step: "targets", url: "https://example.com/maya" });
    expect(ctx.snap.stats).toMatchObject({ pagesRead: 3, people: 1 });
    expect(ctx.run.snap).toBe(ctx.snap);
  });
});

describe("sseFrom", () => {
  it("streams caught-up and live events and closes on the end event", async () => {
    const h = new RunHandle(snap());
    h.emit({ type: "run.started", runId: "r", replay: false, phase: 1 });
    const res = sseFrom(h, -1, new AbortController().signal, "research.done");
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    h.emit({ type: "research.done", stats: h.snap.stats });
    h.emit({ type: "run.completed" });   // after the end event: not sent
    const text = await res.text();
    expect(text.match(/^data: /gm)).toHaveLength(2);
    expect(text).toContain("id: 1\n");
  });

  it("closes right away when the catch-up already contains the end event", async () => {
    const h = new RunHandle(snap());
    h.emit({ type: "research.done", stats: h.snap.stats });
    const text = await sseFrom(h, -1, new AbortController().signal, "research.done").text();
    expect(text.match(/^data: /gm)).toHaveLength(1);
    expect(h.subs.size).toBe(0);
  });

  it("sends a comment at once and a heartbeat every PING_MS while the run is quiet", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const h = new RunHandle(snap());
    const ac = new AbortController();
    const reader = sseFrom(h, -1, ac.signal, "research.done").body!.pipeThrough(new TextDecoderStream()).getReader();
    expect(PING_MS).toBeLessThanOrEqual(15_000);   // at least one line every 15 s (07 § Timeouts)
    expect((await reader.read()).value).toBe(": open\n\n");
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(PING_MS);
      expect((await reader.read()).value).toBe(": ping\n\n");
    }
    ac.abort();                                     // the browser left: the stream ends, pings stop
    expect((await reader.read()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
