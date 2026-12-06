import { afterEach, describe, expect, it, vi } from "vitest";
import { events as storedEvents, loadSnapshot } from "./db";
import type { RunEvent } from "./events";
import { getRun, registry } from "./registry";
import { applyKnow, canStartPhase2, createRun, isActive, makeCtx, phase2, runKey, STEP_GRACE_MS, sweepRegistry } from "./runner";
import { PHASE1, PHASE2 } from "./steps";
import type { Step } from "./steps/types";
import { RunEventSchema } from "./schemas";
import { setFetchForTests } from "./http";
import { llm } from "./llm";
import { resetNet, stubKeys } from "./testing/fakeNet";
import type { Path } from "./types";
import { z } from "zod";

const PROFILE = { name: "Kay Brooks", about: "beauty creator", links: [] };
const quick = (id: Step["id"], run: Step["run"] = async ctx => ctx.progress(`did ${id}`)): Step => ({ id, label: id, timeoutMs: 5_000, run });
const P1 = [quick("profile"), quick("spec"), quick("targets"), quick("orbit")];
const P2 = [quick("notes"), quick("rank"), quick("messages"), quick("fallback")];
const types = (evs: RunEvent[]) => evs.map(e => e.type);
const until = (h: ReturnType<typeof createRun>, type: RunEvent["type"]) =>
  new Promise<void>(resolve => { const un = h.subscribe(-1, e => { if (e.type === type) { resolve(); queueMicrotask(un); } }); });

afterEach(() => { registry.clear(); vi.useRealTimers(); });

describe("steps", () => {
  it("cover every step id with the 03 timeouts", () => {
    expect(PHASE1.map(s => [s.id, s.timeoutMs])).toEqual([["profile", 8000], ["spec", 12000], ["targets", 24000], ["orbit", 40000]]);
    expect(PHASE2.map(s => [s.id, s.timeoutMs])).toEqual([["notes", 8000], ["rank", 12000], ["messages", 30000], ["fallback", 20000]]);
  });
});

describe("phases", () => {
  it("phase 1 then phase 2 emit the documented sequence, persisted and schema-valid", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    expect(h.snap.people.a).toMatchObject({ id: "a", name: "Kay Brooks" });
    await h.phase1Done;
    expect(types(h.events)).toEqual([
      "run.started",
      ...Array(4).fill(["step.started", "step.progress", "step.completed"]).flat(),
      "research.done",
    ]);
    expect(h.snap.status).toBe("ready");
    await phase2(h, {}, P2);
    expect(h.events.at(-1)?.type).toBe("run.completed");
    expect(h.events.map(e => e.seq)).toEqual(h.events.map((_, i) => i));
    expect(h.snap.status).toBe("completed");
    for (const e of h.events) expect(RunEventSchema.safeParse(e).success).toBe(true);
    expect(storedEvents(h.snap.id)).toEqual(h.events);
    expect(loadSnapshot(h.snap.id)?.status).toBe("completed");
  });

  it("phase 2 stops research mid-step and keeps going", async () => {
    const slowOrbit = quick("orbit", async ctx => {
      ctx.progress("mapping");
      await new Promise<void>((_r, reject) => ctx.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    });
    const h = createRun(PROFILE, "get a brand deal", [quick("profile"), slowOrbit]);
    await until(h, "step.progress");
    await new Promise(r => setTimeout(r, 20));
    const t0 = Date.now();
    await phase2(h, { focusD: "a" }, P2);
    expect(Date.now() - t0).toBeLessThan(2000);
    const orbitDone = h.events.find(e => e.type === "step.completed" && e.step === "orbit");
    expect(orbitDone).toMatchObject({ partial: true });
    const t = types(h.events);
    expect(t.indexOf("research.done")).toBeLessThan(t.lastIndexOf("run.started"));
    expect(t.at(-1)).toBe("run.completed");
    expect(h.snap.focusD).toBe("a");
  });

  it("a recoverable error is reported and the phase continues", async () => {
    const h = createRun(PROFILE, "get a brand deal", [quick("profile", async () => { throw new Error("page broke"); }), quick("spec")]);
    await h.phase1Done;
    expect(h.events.find(e => e.type === "error")).toMatchObject({ step: "profile", recoverable: true, message: "page broke" });
    expect(h.snap.status).toBe("ready");
  });

  it("a fatal error fails the run and ends the stream", async () => {
    const fatal = Object.assign(new Error("No auth credentials found"), { status: 401 });
    const h = createRun(PROFILE, "get a brand deal", [quick("profile", async () => { throw fatal; }), quick("spec")]);
    await h.phase1Done;
    expect(h.events.at(-1)).toMatchObject({ type: "error", recoverable: false });
    expect(h.snap.status).toBe("failed");
    expect(canStartPhase2(h)).toBe(false);
  });

  it("a step that times out completes as partial", async () => {
    const h = createRun(PROFILE, "get a brand deal", [{ id: "profile", label: "p", timeoutMs: 30, run: ctx => new Promise((_r, rej) => ctx.signal.addEventListener("abort", () => rej(new Error("t")))) }]);
    await h.phase1Done;
    expect(h.events.find(e => e.type === "step.completed")).toMatchObject({ partial: true });
  });
});

describe("phase 2 fatal model error after ranking (#79)", () => {
  afterEach(() => resetNet());
  const path = { id: "p1", kind: "known", nodes: ["a", "a"], edges: [], fit: 1, linkStrengths: [], score: 1,
    weakest: { index: 0, label: "x" }, flags: [], why: "you know them" } satisfies Path;
  const rank = quick("rank", async ctx => {
    ctx.snap.paths = [path];
    ctx.run.emit({ type: "path.ranked", paths: [path], people: {} });
  });
  // Step 7 asks the model for a message and OpenRouter says the credits are gone.
  const messages = quick("messages", async ctx => {
    await llm({ tier: "strong", prompt: "write", schema: z.object({ text: z.string() }), tag: "messages", signal: ctx.signal }, ctx.run);
  });
  const outOfCredits = () => setFetchForTests(async () => Response.json({ error: { message: "Insufficient credits" } }, { status: 402 }));

  it("keeps the ranked paths, reports one error, and still completes the run", async () => {
    stubKeys();
    outOfCredits();
    const fallbackRan = vi.fn();
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    await phase2(h, {}, [quick("notes"), rank, messages, quick("fallback", async () => fallbackRan())]);
    expect(h.snap.status).toBe("completed");
    expect(h.snap.paths).toEqual([path]);
    expect(h.snap.partial).toMatchObject({ step: "messages" });
    expect(h.snap.partial?.message).toMatch(/Messages unavailable.*paths are kept/);
    const errors = h.events.filter(e => e.type === "error");
    expect(errors).toHaveLength(1);
    // Recoverable, because app/state.ts sends a non-recoverable error to the error screen.
    expect(errors[0]).toMatchObject({ step: "messages", recoverable: true });
    expect(h.events.some(e => e.type === "step.progress" && e.step === "messages" && /Messages unavailable/.test(e.message))).toBe(true);
    expect(h.events.find(e => e.type === "step.completed" && e.step === "messages")).toMatchObject({ partial: true });
    expect(fallbackRan).not.toHaveBeenCalled();
    expect(h.events.at(-1)?.type).toBe("run.completed");
    for (const e of h.events) expect(RunEventSchema.safeParse(e).success, JSON.stringify(e)).toBe(true);
    expect(loadSnapshot(h.snap.id)).toMatchObject({ status: "completed", paths: [path], partial: { step: "messages" } });
  });

  it("before anything is ranked, a fatal error still fails the run", async () => {
    stubKeys();
    outOfCredits();
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    await phase2(h, {}, [quick("notes"), messages, rank]);
    expect(h.snap.status).toBe("failed");
    expect(h.events.at(-1)).toMatchObject({ type: "error", recoverable: false });
    expect(h.events.some(e => e.type === "run.completed")).toBe(false);
  });

  it("a re-rank that fails before ranking doesn't keep the old paths", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    await phase2(h, {}, [rank]);
    stubKeys();
    outOfCredits();
    await phase2(h, {}, [messages, rank]);
    expect(h.snap.status).toBe("failed");
  });
});

describe("resilience", () => {
  it("a step that ignores its signal is left behind after the grace, and the run goes on", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const deaf = quick("orbit", () => new Promise<void>(() => {}));   // never settles, never listens
    deaf.timeoutMs = 1_000;
    const h = createRun(PROFILE, "get a brand deal", [quick("profile"), deaf]);
    await vi.advanceTimersByTimeAsync(1_000 + STEP_GRACE_MS + 10);
    await h.phase1Done;
    expect(h.events.find(e => e.type === "step.completed" && e.step === "orbit")).toMatchObject({ partial: true });
    expect(h.events.some(e => e.type === "step.progress" && e.step === "orbit" && /Took too long/.test(e.message))).toBe(true);
    expect(h.events.at(-1)?.type).toBe("research.done");
  });

  it("a step that extends its budget (the orbit top-up, D58) is not cut at its timeout", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const longer = quick("orbit", ctx => new Promise<void>((resolve, reject) => {
      ctx.extend?.(2_000);
      ctx.signal.addEventListener("abort", () => reject(new Error("cut")), { once: true });
      setTimeout(resolve, 2_500);
    }));
    longer.timeoutMs = 1_000;
    const h = createRun(PROFILE, "get a brand deal", [longer]);
    await vi.advanceTimersByTimeAsync(3_000);
    await h.phase1Done;
    const done = h.events.find(e => e.type === "step.completed" && e.step === "orbit");
    expect(done).toBeDefined();
    expect(done && "partial" in done ? done.partial : undefined).toBeUndefined();
  });

  it("a step left behind that rejects later causes no unhandled rejection", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const late = quick("orbit", () => new Promise<void>((_r, rej) => setTimeout(() => rej(new Error("late")), 60_000)));
    late.timeoutMs = 1_000;
    const h = createRun(PROFILE, "get a brand deal", [late]);
    await vi.advanceTimersByTimeAsync(70_000);
    await h.phase1Done;
    expect(h.snap.status).toBe("ready");
  });

  it("a subscriber that throws doesn't break the step or the other subscribers", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    h.subscribe(-1, e => { if (e.type === "step.progress" && e.step !== "profile") throw new Error("bad listener"); });
    const seen: string[] = [];
    h.subscribe(-1, e => seen.push(e.type));
    await h.phase1Done;
    await phase2(h, {}, P2);
    expect(seen.at(-1)).toBe("run.completed");
    expect(h.events.some(e => e.type === "error")).toBe(false);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("bumpStats", () => {
  it("emits at most 2 stats events per second, with the latest numbers", () => {
    vi.useFakeTimers();
    const h = createRun(PROFILE, "get a brand deal", []);
    const { ctx, flush } = makeCtx(h, quick("orbit"), new AbortController().signal);
    const before = h.events.length;
    for (let i = 0; i < 100; i++) { ctx.bumpStats({ pagesRead: 1 }); vi.advanceTimersByTime(20); }   // 2 seconds
    flush();
    const stats = h.events.slice(before).filter(e => e.type === "stats");
    expect(stats.length).toBeGreaterThanOrEqual(3);
    expect(stats.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < stats.length; i++) expect(stats[i].t - stats[i - 1].t).toBeGreaterThanOrEqual(500);
    expect(stats.at(-1)).toMatchObject({ stats: { pagesRead: 100 } });
  });

  it("takes the verified, rejected and people counts from the snapshot, not the bumps", () => {
    const h = createRun(PROFILE, "get a brand deal", []);
    const { ctx, flush } = makeCtx(h, quick("orbit"), new AbortController().signal);
    const dup = (id: string, quote: string) => ({ id, from: "d1", to: "luka", relation: "collaborated" as const, evidenceUrl: "https://x.example",
      evidenceQuote: quote, evidenceVia: "page" as const, pageDate: "unknown", confidence: 0.8, foundVia: [] });
    h.snap.edges.push(dup("e1", "first quote"), dup("e2", "second quote"));
    h.snap.near.d1 = [{ personId: "luka", ring: "linked" }];
    ctx.bumpStats({ edgesVerified: 1, people: 1 });
    ctx.bumpStats({ edgesVerified: 1, people: 1 });
    flush();
    expect(h.snap.stats).toMatchObject({ edgesVerified: 1, people: 1, edgesRejected: 0 });
  });
});

describe("taps", () => {
  it("404 for unknown people, ok for known, 409 while ranking; saved each time", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    expect(applyKnow(h, { personId: "nobody", closeness: 2 })).toMatchObject({ ok: false, status: 404 });
    expect(applyKnow(h, { personId: "a", closeness: 3, voiceNote: "we go way back" })).toEqual({ ok: true });
    expect(loadSnapshot(h.snap.id)?.knows.a).toMatchObject({ closeness: 3, voiceNote: "we go way back" });
    expect(applyKnow(h, { personId: "a", dismiss: true })).toEqual({ ok: true });
    expect(h.snap.dismissed).toEqual(["a"]);
    expect(applyKnow(h, { personId: "a", remove: true })).toEqual({ ok: true });
    expect(h.snap.knows.a).toBeUndefined();

    const p = phase2(h, {}, P2);
    expect(applyKnow(h, { personId: "a", closeness: 1 })).toMatchObject({ ok: false, status: 409 });
    expect(canStartPhase2(h)).toBe(false);
    await p;
    expect(applyKnow(h, { personId: "a", closeness: 1 })).toEqual({ ok: true });
  });
});

describe("rebuild from SQLite", () => {
  it("getRun rebuilds a run's snapshot and events, and phase 2 continues the seq", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    applyKnow(h, { personId: "a", closeness: 2 });
    const id = h.snap.id;
    const n = h.events.length;
    registry.clear();                              // as after a restart

    const r = getRun(id)!;
    expect(r).not.toBe(h);
    expect(r.snap.knows.a?.closeness).toBe(2);
    expect(r.events).toHaveLength(n);
    expect(isActive(r)).toBe(false);
    await phase2(r, {}, P2);
    expect(r.events.slice(n).map(e => e.seq)).toEqual(r.events.slice(n).map((_, i) => n + i));
    expect(r.events.at(-1)?.type).toBe("run.completed");
  });

  it("a run that was mid-research comes back ready", async () => {
    const h = createRun(PROFILE, "get a brand deal", [quick("profile", ctx => new Promise(r => ctx.signal.addEventListener("abort", () => r())))]);
    const id = h.snap.id;
    registry.clear();
    expect(getRun(id)?.snap.status).toBe("ready");
    h.research.abort();
    await h.phase1Done;
  });

  it("idle runs leave the registry after an hour", async () => {
    const h = createRun(PROFILE, "get a brand deal", P1);
    await h.phase1Done;
    sweepRegistry(Date.now() + 30 * 60 * 1000);
    expect(registry.has(h.snap.id)).toBe(true);
    sweepRegistry(Date.now() + 61 * 60 * 1000);
    expect(registry.has(h.snap.id)).toBe(false);
    expect(getRun(h.snap.id)?.snap.id).toBe(h.snap.id);
  });
});

it("runKey ignores the about line, case, whitespace and link order", () => {
  const k = runKey({ name: "Kay", about: "a", links: ["https://b.example/", "http://a.example/x?utm_source=1"] }, "Get  a brand deal");
  expect(runKey({ name: " kay ", about: "other", links: ["https://a.example/x", "https://b.example"] }, "get a brand deal ")).toBe(k);
  expect(runKey({ name: "Kay", links: [] }, "get a brand deal")).not.toBe(k);
  // D49: no known names keeps the old key; names join it, in any order or spelling.
  const p = { name: "Kay", links: [] };
  expect(runKey(p, "get a brand deal", [])).toBe(runKey(p, "get a brand deal"));
  const kk = runKey(p, "get a brand deal", [{ name: "Arina Hemati" }, { name: "Sam Okafor", closeness: 3 }]);
  expect(kk).not.toBe(runKey(p, "get a brand deal"));
  expect(runKey(p, "get a brand deal", [{ name: "sam  okafor" }, { name: "Arina Hemati" }])).toBe(kk);
});
