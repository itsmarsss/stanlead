// D59: the LinkedIn tab's driver with a fake page and a fake CDP session: no browser, no linkedin.com.
// The fake list behaves as LinkedIn's does in a background tab: more cards load only when the tab
// renders a frame while the list is at its bottom (an IntersectionObserver), after a fetch.
import { describe, expect, it } from "vitest";
import type { CdpTab } from "./cdp";
import { drive, GROW_MS, type DriveDeps } from "./li-drive";
import type { PageCmd, PageReply } from "./li-read";

const ROW = 64, VIEW = 600, X = 500, Y = 400;

function world(o: { total?: number; first?: number; batch?: number; fetchMs?: number; wheelMisses?: boolean; cover?: boolean } = {}) {
  const total = o.total ?? 237, batch = o.batch ?? 30, fetchMs = o.fetchMs ?? 500;
  let now = 0, top = 0, count = o.first ?? 30, loadAt: number | null = null;
  const log: string[] = [];
  const max = () => Math.max(0, count * ROW - VIEW);
  const atBottom = () => top >= max() - 4;
  const render = () => {                                   // one frame: what an IntersectionObserver sees
    if (loadAt !== null && now >= loadAt) { count = Math.min(total, count + batch); loadAt = null; }
    if (atBottom() && count < total && loadAt === null) loadAt = now + fetchMs;
  };
  const script = async (cmd: PageCmd): Promise<PageReply> => {
    log.push(cmd.op);
    if (cmd.op === "measure") return { ok: true, measure: { x: X, y: Y, step: 500, top, atBottom: atBottom(), count, last: `/in/p${count}/` } };
    if (cmd.op === "scroll") { top = cmd.to === "bottom" ? max() : Math.min(max(), top + 500); return { ok: true, scrolled: true }; }
    if (cmd.op === "locate") return o.cover ? { ok: false, why: "something covers the button" } : { ok: true, at: { x: 320, y: 410 }, control: cmd.control };
    if (cmd.op === "click") return { ok: true, clicked: cmd.control };
    return { ok: true, url: "u", title: "t", text: "", kind: "connections", connections: [], results: [], controls: { showMore: false, next: false } };
  };
  const clicks: [number, number][] = [];
  let frames = 0;
  const cdp: CdpTab = {
    tabId: 1, detached: () => null, send: async () => ({}) as never,
    frame: async () => { frames++; render(); return "f"; }, lastFrame: () => "f",
    wheel: async (x, y, dy) => { if (!o.wheelMisses && x === X && y === Y) top = Math.min(max(), top + dy); frames++; render(); },
    click: async (x, y) => { clicks.push([x, y]); },
    detach: async () => {},
  };
  const deps = (withCdp = true): DriveDeps => ({ script, cdp: () => (withCdp ? cdp : null), sleep: async ms => { now += ms; }, now: () => now });
  return { deps, log, clicks, get count() { return count; }, get top() { return top; }, get now() { return now; }, get frames() { return frames; } };
}

describe("drive: scroll (CDP)", () => {
  it("wheels down the list until LinkedIn loads the next batch", async () => {
    const w = world();
    const r = await drive(w.deps(), { op: "scroll" });
    expect(r).toMatchObject({ ok: true, scrolled: true, grew: true });
    expect(w.count).toBe(60);
    expect(w.frames).toBeGreaterThan(0);
  });

  it("reads all 237 by scrolling, where the page script alone never gets past the first 30", async () => {
    const w = world();
    for (let i = 0; i < 20 && w.count < 237; i++) await drive(w.deps(), { op: "scroll" });
    expect(w.count).toBe(237);
    const old = world();
    for (let i = 0; i < 20; i++) await drive(old.deps(false), { op: "scroll" });
    expect(old.count).toBe(30);                              // no frames: the observer never fires
  });

  it("at the real bottom, waits GROW_MS for more and says it's at the bottom", async () => {
    const w = world({ total: 30 });
    const r = await drive(w.deps(), { op: "scroll" });
    expect(r).toMatchObject({ ok: true, grew: false, atBottom: true });
    expect(w.now).toBeGreaterThanOrEqual(GROW_MS);
    expect(w.now).toBeLessThan(GROW_MS + 10_000);
  });

  it("to the bottom: keeps going past late cards until the bottom stays the bottom", async () => {
    const w = world({ total: 50, first: 10, batch: 20 });
    const r = await drive(w.deps(), { op: "scroll", to: "bottom" });
    expect(r).toMatchObject({ ok: true, atBottom: true, grew: true });
    expect(w.count).toBe(50);
  });

  it("when the wheel doesn't move the list, the page script scrolls it instead", async () => {
    const w = world({ wheelMisses: true });
    await drive(w.deps(), { op: "scroll" });
    expect(w.log).toContain("scroll");
    expect(w.top).toBeGreaterThan(0);
  });
});

describe("drive: click (CDP)", () => {
  it("presses the control with a real click where the page located it", async () => {
    const w = world();
    const r = await drive(w.deps(), { op: "click", control: "show-more" });
    expect(r).toEqual({ ok: true, clicked: "show-more" });
    expect(w.clicks).toEqual([[320, 410]]);
    expect(w.log.filter(op => op === "locate")).toHaveLength(2);   // located, rendered, located again
    expect(w.log).not.toContain("click");                          // never element.click() when CDP is on
  });

  it("clicks nothing when the page refuses (covered, wrong page, not an allowed button)", async () => {
    const w = world({ cover: true });
    expect(await drive(w.deps(), { op: "click", control: "next" })).toEqual({ ok: false, why: "something covers the button" });
    expect(w.clicks).toEqual([]);
  });
});

describe("drive: without the debugger", () => {
  it("passes every command to the page script, as before D59", async () => {
    const w = world();
    await drive(w.deps(false), { op: "scroll" });
    await drive(w.deps(false), { op: "click", control: "show-more" });
    await drive(w.deps(false), { op: "read" });
    expect(w.log).toEqual(["scroll", "click", "read"]);
    expect(w.frames).toBe(0);
  });
});
