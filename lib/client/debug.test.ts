import { describe, expect, it } from "vitest";
import type { DebugInfo } from "../events";
import { cacheRate, fmtMs, isToggleKey, isTyping, stepRows, tokenTotals } from "./debug";

const body = { tagName: "BODY" };

describe("isToggleKey", () => {
  it("toggles on a bare d (or D with Shift) outside a field", () => {
    expect(isToggleKey({ key: "d" }, body)).toBe(true);
    expect(isToggleKey({ key: "D" }, body)).toBe(true);
    expect(isToggleKey({ key: "d" }, null)).toBe(true);
    expect(isToggleKey({ key: "d" }, { tagName: "BUTTON" })).toBe(true);
  });

  it("ignores a d typed in an input, textarea, select or contenteditable", () => {
    for (const t of [{ tagName: "INPUT" }, { tagName: "textarea" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }]) {
      expect(isTyping(t)).toBe(true);
      expect(isToggleKey({ key: "d" }, t)).toBe(false);
    }
  });

  it("ignores other keys, modifier shortcuts and key repeat", () => {
    expect(isToggleKey({ key: "e" }, body)).toBe(false);
    expect(isToggleKey({ key: "d", ctrlKey: true }, body)).toBe(false);
    expect(isToggleKey({ key: "d", metaKey: true }, body)).toBe(false);
    expect(isToggleKey({ key: "d", altKey: true }, body)).toBe(false);
    expect(isToggleKey({ key: "d", repeat: true }, body)).toBe(false);
  });

  it("two presses open then close", () => {
    let open = false;
    for (const _ of [1, 2]) if (isToggleKey({ key: "d" }, body)) open = !open;
    expect(open).toBe(false);
    if (isToggleKey({ key: "d" }, { tagName: "INPUT" })) open = !open;
    expect(open).toBe(false);
  });
});

const ev: DebugInfo[] = [
  { tag: "spec", cache: false, model: "fast-m", inTok: 100, outTok: 20, ms: 900 },
  { tag: "spec", cache: true, model: "fast-m" },
  { tag: "rank", cache: false, model: "strong-m", inTok: 1000, outTok: 300 },
  { tag: "serper", cache: true, query: "q" },
  { tag: "page", cache: false, url: "https://x.example" },
];

describe("tokenTotals / cacheRate", () => {
  it("sums tokens per model, biggest first; cache hits count as calls with no tokens", () => {
    expect(tokenTotals(ev)).toEqual([
      { model: "strong-m", calls: 1, cached: 0, inTok: 1000, outTok: 300 },
      { model: "fast-m", calls: 2, cached: 1, inTok: 100, outTok: 20 },
    ]);
  });

  it("rates hits over every llm / search / page call", () => {
    expect(cacheRate(ev)).toEqual({ hits: 2, total: 5, rate: 0.4 });
    expect(cacheRate([])).toEqual({ hits: 0, total: 0, rate: undefined });
  });
});

describe("stepRows", () => {
  it("lists steps in pipeline order with stream and server times", () => {
    const rows = stepRows(
      { orbit: { status: "partial", ms: 4000 }, profile: { status: "done", ms: 1200 }, rank: { status: "running" } },
      { profile: 1200, orbit: 4000, spec: 800 },
    );
    expect(rows).toEqual([
      { step: "profile", streamMs: 1200, status: "done", serverMs: 1200 },
      { step: "spec", streamMs: undefined, status: undefined, serverMs: 800 },
      { step: "orbit", streamMs: 4000, status: "partial", serverMs: 4000 },
      { step: "rank", streamMs: undefined, status: "running", serverMs: undefined },
    ]);
  });

  it("works with no server snapshot", () => {
    expect(stepRows({}, undefined)).toEqual([]);
  });
});

it("fmtMs", () => {
  expect(fmtMs(undefined)).toBe("–");
  expect(fmtMs(850)).toBe("850 ms");
  expect(fmtMs(61_000)).toBe("61.0 s");
});
