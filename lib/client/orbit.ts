// Orbit layout (dev/docs/06-frontend.md § Orbit view). Pure: no DOM, no React.
// Slots are fixed positions on two ellipses, found greedily so no two chip boxes overlap.
// People take the free slot nearest the next golden-angle step, so a stream of arrivals
// spreads out, and a placed chip keeps its slot until it upgrades (org → linked) or leaves.
import type { Near, Ring } from "../types";

export const CHIP = { w: 168, h: 44 } as const;
export const CAPS: Record<Ring, number> = { linked: 14, org: 18 };
const GAP = 10;
const GOLDEN = 137.508;
// The first arrival lands upper-right, where the eye goes first after the centre.
const START = -50;

export type Box = { x: number; y: number; w: number; h: number };   // centre-based
export type Slot = { x: number; y: number; angle: number };          // container px; angle in degrees, 0 = right, clockwise
export type Geometry = {
  width: number; height: number; cx: number; cy: number;
  rx: Record<Ring, number>; ry: Record<Ring, number>;
  centre: Box; you: Box;
  slots: Record<Ring, Slot[]>;     // sorted clockwise from the top: this is the Tab order
  order: Record<Ring, number[]>;   // slot indices in fill order (golden-angle spread)
};

type Base = Omit<Geometry, "slots" | "order">;

export type Placement = Record<string, { ring: Ring; slot: number }>;   // slot -1 = overflow ("+N more")

const overlaps = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w + GAP * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + GAP * 2;

const inside = (b: Box, width: number, height: number) =>
  b.x - b.w / 2 >= 4 && b.x + b.w / 2 <= width - 4 && b.y - b.h / 2 >= 4 && b.y + b.h / 2 <= height - 4;

// Clockwise angle from the top (−90°), in [0, 360).
const fromTop = (deg: number) => (((deg + 90) % 360) + 360) % 360;
const angDist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

// Points along the ellipse, spaced evenly in "chip units": a step's length is the larger of
// |dx| / chip width and |dy| / chip height, so wide chips get more room across the top and
// bottom, where they sit side by side, than down the sides, where they stack.
function ellipseTable(g: Base, ring: Ring) {
  const pts: { x: number; y: number; angle: number; at: number }[] = [];
  let at = 0;
  for (let i = 0; i <= 720; i++) {
    const angle = -90 + i * 0.5;
    const rad = (angle * Math.PI) / 180;
    const x = g.cx + g.rx[ring] * Math.cos(rad), y = g.cy + g.ry[ring] * Math.sin(rad);
    const last = pts.at(-1);
    if (last) at += Math.max(Math.abs(x - last.x) / (CHIP.w + GAP), Math.abs(y - last.y) / (CHIP.h + GAP));
    pts.push({ x, y, angle, at });
  }
  return pts;
}

// Tries n evenly spaced points at several phases; points that hit the centre, the You node,
// the other ring or the container edge are dropped. Keeps the layout with the most chips.
function ringSlots(ring: Ring, g: Base, taken: Box[]): Slot[] {
  const table = ellipseTable(g, ring);
  const total = table.at(-1)!.at;
  const boxAt = (p: { x: number; y: number }): Box => ({ x: p.x, y: p.y, w: CHIP.w, h: CHIP.h });
  let best: Slot[] = [];
  for (let n = 1; n <= CAPS[ring] + 8; n++) {
    for (let phase = 0; phase < 1; phase += 1 / 12) {
      const out: Slot[] = [];
      let j = 0;
      for (let k = 0; k < n; k++) {
        const want = ((k + phase) * total) / n;
        while (j < table.length - 1 && table[j].at < want) j++;
        const p = table[j];
        const box = boxAt(p);
        if (!inside(box, g.width, g.height) || taken.some(t => overlaps(t, box))) continue;
        out.push({ x: p.x, y: p.y, angle: p.angle });
      }
      const clash = out.some((a, i) => out.some((b, k) => k > i && overlaps(boxAt(a), boxAt(b))));
      if (!clash && out.length > best.length && out.length <= CAPS[ring]) best = out;
    }
  }
  taken.push(...best.map(boxAt));
  return best.sort((a, b) => fromTop(a.angle) - fromTop(b.angle));
}

export function fillOrder(slots: Slot[]): number[] {
  const free = new Set(slots.map((_, i) => i));
  const order: number[] = [];
  for (let k = 0; free.size; k++) {
    const want = START + k * GOLDEN;
    let best = -1, bestD = Infinity;
    for (const i of free) {
      const d = angDist(slots[i].angle, want);
      if (d < bestD) { best = i; bestD = d; }
    }
    order.push(best);
    free.delete(best);
  }
  return order;
}

// Ring radii follow the spec (≈230 / 350 px) and shrink to fit the container.
export function orbitGeometry(width: number, height: number): Geometry {
  const cx = width / 2 + 24;                 // nudged right: the You node sits on the left edge
  const cy = height / 2;
  const rx2 = Math.max(160, Math.min(370, width / 2 - CHIP.w / 2 - 8));
  const ry2 = Math.max(120, Math.min(330, height / 2 - CHIP.h / 2 - 8));
  const centre: Box = { x: cx, y: cy, w: 220, h: 232 };   // the target card, centred on (cx, cy): photo, name, role, match and button
  // Ring 1 must clear the centre node at its sides and top.
  const rx = { linked: Math.round(Math.max(rx2 * 0.64, centre.w / 2 + CHIP.w / 2 + GAP)), org: Math.round(rx2) };
  const ry = { linked: Math.round(Math.max(ry2 * 0.64, centre.h / 2 + CHIP.h / 2 + GAP)), org: Math.round(ry2) };
  const you: Box = { x: 40, y: cy, w: 64, h: 84 };
  const base = { width, height, cx, cy, rx, ry, centre, you };
  const taken: Box[] = [centre, you];
  const slots = { linked: ringSlots("linked", base, taken), org: ringSlots("org", base, taken) };
  return { ...base, slots, order: { linked: fillOrder(slots.linked), org: fillOrder(slots.org) } };
}

// Stable assignment: kept chips keep their slot; an org → linked upgrade takes a new linked
// slot; new (and overflowed) people take the next free slot in fill order, else overflow.
export function place(prev: Placement, near: Near[], order: Record<Ring, number[]>): Placement {
  const next: Placement = {};
  const used: Record<Ring, Set<number>> = { linked: new Set(), org: new Set() };
  const valid = (ring: Ring, slot: number) => slot >= 0 && order[ring].includes(slot);

  for (const n of near) {
    const p = prev[n.personId];
    if (p && p.ring === n.ring && valid(p.ring, p.slot) && !used[p.ring].has(p.slot)) {
      next[n.personId] = p;
      used[p.ring].add(p.slot);
    }
  }
  for (const n of near) {
    if (next[n.personId]) continue;
    const slot = order[n.ring].find(i => !used[n.ring].has(i)) ?? -1;
    if (slot >= 0) used[n.ring].add(slot);
    next[n.personId] = { ring: n.ring, slot };
  }
  return next;
}

// Slot order for Tab: ring 1 clockwise from the top, then ring 2, then the overflow.
export function tabOrder(pl: Placement, g: Geometry): string[] {
  const key = (id: string) => {
    const p = pl[id];
    if (p.slot < 0) return 2000;
    return (p.ring === "linked" ? 0 : 1000) + fromTop(g.slots[p.ring][p.slot].angle);
  };
  return Object.keys(pl).sort((a, b) => key(a) - key(b));
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";
