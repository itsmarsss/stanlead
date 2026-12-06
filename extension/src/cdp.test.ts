// D59: the CDP layer with a fake chrome.debugger: no browser.
import { describe, expect, it, vi } from "vitest";
import { attachTab, type DebuggerApi } from "./cdp";

type Listener = (source: { tabId?: number }, reason: string) => void;

function fakeDebugger(o: { refuse?: string; hang?: string[] } = {}) {
  const sent: { tabId?: number; method: string; params?: Record<string, unknown> }[] = [];
  const listeners = new Set<Listener>();
  const api: DebuggerApi = {
    attach: vi.fn(async () => { if (o.refuse) throw new Error(o.refuse); }),
    detach: vi.fn(async () => {}),
    sendCommand: async (t, method, params) => {
      sent.push({ tabId: t.tabId, method, params });
      if (o.hang?.includes(method)) return new Promise(() => {});
      return method === "Page.captureScreenshot" ? { data: `frame${sent.length}` } : {};
    },
    onDetach: { addListener: l => listeners.add(l), removeListener: l => listeners.delete(l) },
  };
  return { api, sent, listeners, fire: (tabId: number, reason: string) => { for (const l of [...listeners]) l({ tabId }, reason); } };
}

describe("attachTab", () => {
  it("attaches to that one tab, focuses it, and keeps the latest frame", async () => {
    const d = fakeDebugger();
    const t = await attachTab(d.api, 7);
    if ("why" in t) throw new Error(t.why);
    expect(d.api.attach).toHaveBeenCalledWith({ tabId: 7 }, "1.3");
    expect(d.sent.map(s => s.method)).toEqual(["Emulation.setFocusEmulationEnabled", "Page.setWebLifecycleState"]);
    expect(await t.frame()).toMatch(/^frame/);
    expect(t.lastFrame()).toMatch(/^frame/);
    expect(d.sent.every(s => s.tabId === 7)).toBe(true);
  });

  it("says why when Chrome refuses (DevTools open, another debugger)", async () => {
    const d = fakeDebugger({ refuse: "Another debugger is already attached to the tab with id: 7." });
    expect(await attachTab(d.api, 7)).toEqual({ why: "Another debugger is already attached to the tab with id: 7." });
  });

  it("wheels with a real mouseWheel event, with a frame so the hidden tab handles it", async () => {
    const d = fakeDebugger();
    const t = await attachTab(d.api, 7);
    if ("why" in t) throw new Error(t.why);
    d.sent.length = 0;
    await t.wheel(600, 400, 700);
    expect(d.sent).toEqual([
      { tabId: 7, method: "Input.dispatchMouseEvent", params: { type: "mouseWheel", x: 600, y: 400, deltaX: 0, deltaY: 700 } },
      { tabId: 7, method: "Page.captureScreenshot", params: expect.objectContaining({ format: "jpeg" }) },
    ]);
  });

  it("clicks with move, press and release at the point it was given", async () => {
    const d = fakeDebugger();
    const t = await attachTab(d.api, 7);
    if ("why" in t) throw new Error(t.why);
    d.sent.length = 0;
    await t.click(120, 340);
    const input = d.sent.filter(s => s.method === "Input.dispatchMouseEvent").map(s => s.params);
    expect(input.map(p => p?.type)).toEqual(["mouseMoved", "mousePressed", "mouseReleased"]);
    expect(input.every(p => p?.x === 120 && p?.y === 340)).toBe(true);
    expect(input[1]).toMatchObject({ button: "left", clickCount: 1 });
  });

  it("a stuck command times out instead of hanging the job", async () => {
    vi.useFakeTimers();
    try {
      const d = fakeDebugger({ hang: ["Page.captureScreenshot"] });
      const p = attachTab(d.api, 7);
      await vi.advanceTimersByTimeAsync(0);
      const t = await p;
      if ("why" in t) throw new Error(t.why);
      const f = t.frame();
      await vi.advanceTimersByTimeAsync(6_000);
      expect(await f).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it("Cancel on Chrome's bar ends the session once, and nothing more is sent", async () => {
    const d = fakeDebugger();
    const onDetach = vi.fn();
    const t = await attachTab(d.api, 7, onDetach);
    if ("why" in t) throw new Error(t.why);
    d.fire(8, "canceled_by_user");                 // another tab: not ours
    expect(onDetach).not.toHaveBeenCalled();
    d.fire(7, "canceled_by_user");
    d.fire(7, "canceled_by_user");
    expect(onDetach).toHaveBeenCalledTimes(1);
    expect(onDetach).toHaveBeenCalledWith("canceled_by_user");
    expect(t.detached()).toBe("canceled_by_user");
    await expect(t.send("Runtime.evaluate")).rejects.toThrow(/detached/);
    expect(d.listeners.size).toBe(0);
  });

  it("detach at the end of a job detaches once and doesn't report itself as a stop", async () => {
    const d = fakeDebugger();
    const onDetach = vi.fn();
    const t = await attachTab(d.api, 7, onDetach);
    if ("why" in t) throw new Error(t.why);
    await t.detach();
    await t.detach();
    expect(d.api.detach).toHaveBeenCalledTimes(1);
    expect(d.listeners.size).toBe(0);
    expect(onDetach).not.toHaveBeenCalled();
  });
});
