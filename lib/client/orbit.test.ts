import { describe, expect, it } from "vitest";
import { CAPS, CHIP, fillOrder, initials, orbitGeometry, place, tabOrder } from "./orbit";
import type { Near } from "../types";

// The orbit area at 1440 × 900 with the browser at 110% (1309 × 818 CSS px), minus the
// header, target tabs and right rail.
const PROJECTOR = { w: 940, h: 660 };

const boxes = (g: ReturnType<typeof orbitGeometry>) =>
  [...g.slots.linked, ...g.slots.org].map(s => ({ x: s.x, y: s.y, w: CHIP.w, h: CHIP.h }));
const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
const people = (n: number, ring: "linked" | "org" = "linked"): Near[] =>
  Array.from({ length: n }, (_, i) => ({ personId: `${ring}-${i}`, ring }));

describe("orbitGeometry", () => {
  for (const [w, h] of [[PROJECTOR.w, PROJECTOR.h], [1100, 760], [960, 600], [700, 520]]) {
    it(`never overlaps chips, the centre or the You node at ${w}×${h}`, () => {
      const g = orbitGeometry(w, h);
      const all = boxes(g);
      for (let i = 0; i < all.length; i++) {
        expect(hit(all[i], g.centre)).toBe(false);
        expect(hit(all[i], g.you)).toBe(false);
        for (let j = i + 1; j < all.length; j++) expect(hit(all[i], all[j])).toBe(false);
        expect(all[i].x - CHIP.w / 2).toBeGreaterThanOrEqual(0);
        expect(all[i].x + CHIP.w / 2).toBeLessThanOrEqual(w);
        expect(all[i].y - CHIP.h / 2).toBeGreaterThanOrEqual(0);
        expect(all[i].y + CHIP.h / 2).toBeLessThanOrEqual(h);
      }
      expect(g.slots.linked.length).toBeLessThanOrEqual(CAPS.linked);
      expect(g.slots.org.length).toBeLessThanOrEqual(CAPS.org);
    });
  }

  it("fits 20+ chips at projector size", () => {
    const g = orbitGeometry(PROJECTOR.w, PROJECTOR.h);
    expect(g.slots.linked.length + g.slots.org.length).toBeGreaterThanOrEqual(20);
  });

  it("is deterministic", () => {
    expect(orbitGeometry(900, 640)).toEqual(orbitGeometry(900, 640));
  });
});

describe("fillOrder", () => {
  it("visits every slot once and spreads the first arrivals apart", () => {
    const g = orbitGeometry(PROJECTOR.w, PROJECTOR.h);
    const order = g.order.linked;
    expect([...order].sort((a, b) => a - b)).toEqual(g.slots.linked.map((_, i) => i));
    const a = g.slots.linked[order[0]], b = g.slots.linked[order[1]];
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(150);
  });
  it("handles no slots", () => expect(fillOrder([])).toEqual([]));
});

describe("place", () => {
  const g = orbitGeometry(PROJECTOR.w, PROJECTOR.h);

  it("streaming 30 people: placed chips never move, the rest overflow", () => {
    let pl = {};
    const stream = [...people(16), ...people(14, "org")];
    const seen: Record<string, number> = {};
    for (let i = 1; i <= stream.length; i++) {
      pl = place(pl, stream.slice(0, i), g.order);
      for (const [id, p] of Object.entries(pl) as [string, { slot: number }][]) {
        if (seen[id] !== undefined && seen[id] >= 0) expect(p.slot).toBe(seen[id]);
        seen[id] = p.slot;
      }
    }
    const placed = Object.values(pl as Record<string, { ring: "linked" | "org"; slot: number }>);
    const linked = placed.filter(p => p.ring === "linked" && p.slot >= 0);
    expect(linked.length).toBe(g.slots.linked.length);
    expect(new Set(linked.map(p => p.slot)).size).toBe(linked.length);
    expect(placed.filter(p => p.slot < 0).length).toBe(30 - g.slots.linked.length - g.slots.org.length);
  });

  it("an org → linked upgrade moves inward; the others stay", () => {
    const a = place({}, [{ personId: "x", ring: "org" }, { personId: "y", ring: "org" }], g.order);
    const b = place(a, [{ personId: "x", ring: "linked" }, { personId: "y", ring: "org" }], g.order);
    expect(b.x.ring).toBe("linked");
    expect(b.y).toEqual(a.y);
  });

  it("a merged-away person frees its slot for the next arrival", () => {
    const a = place({}, people(3), g.order);
    const b = place(a, [people(3)[0], people(3)[2]], g.order);
    expect(b["linked-1"]).toBeUndefined();
    const c = place(b, [people(3)[0], people(3)[2], { personId: "new", ring: "linked" }], g.order);
    expect(c.new.slot).toBe(a["linked-1"].slot);
  });

  it("tab order is ring 1 clockwise, then ring 2, then overflow", () => {
    const pl = place({}, [...people(5), ...people(3, "org")], g.order);
    const ids = tabOrder(pl, g);
    expect(ids.slice(0, 5).every(id => id.startsWith("linked"))).toBe(true);
    const angles = ids.slice(0, 5).map(id => (g.slots.linked[pl[id].slot].angle + 90 + 360) % 360);
    expect(angles).toEqual([...angles].sort((x, y) => x - y));
  });
});

it("initials", () => {
  expect(initials("Maya Lee")).toBe("ML");
  expect(initials("Cher")).toBe("C");
  expect(initials("")).toBe("?");
});
