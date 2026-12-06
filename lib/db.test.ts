import { afterEach, describe, expect, it } from "vitest";
import { TABLES, db, dbOk, events, findLatestCompleted, findPinned, insertEvent, loadConversation, loadSnapshot, pinRun, saveConversation, saveSnapshot } from "./db";
import { RunHandle, setEventSink } from "./registry";
import { emptySnapshot } from "./testing/ctx";
import type { RunSnapshot } from "./types";

afterEach(() => { db().exec("DELETE FROM runs; DELETE FROM run_events;"); });

const snap = (id: string, over: Partial<RunSnapshot> = {}): RunSnapshot =>
  ({ ...emptySnapshot({ name: "Kay Brooks", about: "beauty creator", links: ["https://stan.store/kay"] }, "a skincare brand deal"), id, runKey: "k1", ...over });

describe("db", () => {
  it("creates every table and answers SELECT 1", () => {
    const names = (db().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(r => r.name);
    for (const t of TABLES) expect(names).toContain(t);
    expect(dbOk()).toBe(true);
  });

  it("round-trips a Text StanLead conversation and updates it in place", () => {
    expect(loadConversation("+15550001")).toBeUndefined();
    saveConversation({ handle: "+15550001", state: "profile", goal: "a brand deal", updatedAt: 1 });
    expect(loadConversation("+15550001")).toEqual({ handle: "+15550001", state: "profile", goal: "a brand deal", updatedAt: 1 });
    const full = { handle: "+15550001", state: "numbers" as const, runId: "r1", goal: "a brand deal",
      profile: { name: "Kay Brooks", about: "creator", links: [] }, picks: ["jordan", "sam"], updatedAt: 2 };
    saveConversation(full);
    expect(loadConversation("+15550001")).toEqual(full);
    expect(db().prepare("SELECT COUNT(*) AS n FROM conversations").get()).toEqual({ n: 1 });
    db().exec("DELETE FROM conversations;");
  });

  it("round-trips a snapshot and updates it in place", () => {
    const s = snap("r1", { status: "researching", knows: { a: { personId: "a", closeness: 3, at: 5 } } });
    saveSnapshot(s);
    expect(loadSnapshot("r1")).toEqual(s);
    saveSnapshot({ ...s, status: "ready" });
    expect(loadSnapshot("r1")?.status).toBe("ready");
    expect(loadSnapshot("nope")).toBeUndefined();
  });

  it("stores events per phase in seq order", () => {
    insertEvent("r1", 2, { seq: 1, t: 9, type: "run.completed" });
    insertEvent("r1", 1, { seq: 0, t: 0, type: "run.started", runId: "r1", replay: false, phase: 1 });
    expect(events("r1").map(e => e.seq)).toEqual([0, 1]);
    expect(events("r1", 2).map(e => e.type)).toEqual(["run.completed"]);
  });

  it("finds the latest completed run, pinned first, and pins by label", () => {
    saveSnapshot(snap("old", { status: "completed", createdAt: 1 }));
    saveSnapshot(snap("new", { status: "completed", createdAt: 2 }));
    saveSnapshot(snap("running", { status: "researching", createdAt: 3 }));
    expect(findLatestCompleted("k1")).toEqual({ id: "new", pinned: false });
    pinRun("old", "demo");
    expect(findLatestCompleted("k1")).toEqual({ id: "old", pinned: true });
    expect(findPinned("demo")?.id).toBe("old");
    pinRun("new", "demo");                 // a label names one run
    expect(findPinned("demo")?.id).toBe("new");
    expect(findLatestCompleted("other")).toBeUndefined();
  });

  it("persists every emitted event through the registry sink", () => {
    const h = new RunHandle(snap("r2"));
    h.emit({ type: "run.started", runId: "r2", replay: false, phase: 1 });
    h.phase = 2;
    h.emit({ type: "run.completed" });
    expect(events("r2", 1)).toHaveLength(1);
    expect(events("r2", 2)[0]).toMatchObject({ seq: 1, type: "run.completed" });
    setEventSink(insertEvent);
  });
});
