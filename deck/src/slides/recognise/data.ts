// Slide 3's model, shared by the DOM layer and the 3D scene. Everything is the synthetic mock
// run (content/mock.ts); the slide labels it "mock data".
import { fillOrder, type Slot } from "@app/lib/client/orbit";
import { near, targets, creator, pathCard } from "../../content/mock";

export { creator };
export const OFFERS = pathCard.creator.offers.map(o => o.title);   // what she sells on her Stan Store (demo-card fixture)

// World layout (camera z 10, fov 35: 1 unit ≈ 171 px, screen ≈ (960 + x·171, 540 − y·171)).
export const CENTRE: [number, number, number] = [2.1, -0.35, 0];   // the chosen target, ≈ (1320, 600) px
export const YOU: [number, number, number] = [-0.5, -0.35, 0];    // ≈ (875, 600) px: just outside the outer ring, on its left edge
export const R = { linked: 2.0, org: 2.45 } as const;                 // ring radii (world)
export const TILT = Math.PI / 6;                                    // rings seen from 30° above

// The three people StanLead found who can say yes, in the order the run found them.
export const TARGETS = targets.map(t => ({ id: t.person.id, name: t.person.name, org: t.person.org ?? "",
  role: t.person.headline ?? "", fit: t.fit, reason: t.fitReason }));
export const CHOSEN = TARGETS.findIndex(t => t.id === "maya-lee@glow-recipe");
export const MAYA = TARGETS[CHOSEN];

// The orbit around Maya: one entry per person, in arrival order, at their final ring (Chris Tan
// arrives "at the org" and later upgrades to linked). "Nina C." is the product's unmerged alias
// of Nina Cho (same caption, same brunch), so it is left out here to keep names unambiguous.
type P = { id: string; name: string; ring: "linked" | "org"; quote: string; suggested: boolean };
const seen = new Map<string, P>();
for (const n of near) {
  if (n.dId !== MAYA.id || /\b[A-Z]\.$/.test(n.person.name)) continue;
  const prev = seen.get(n.person.id);
  seen.set(n.person.id, { id: n.person.id, name: n.person.name, ring: prev?.ring === "linked" ? "linked" : n.ring,
    quote: prev?.quote ?? n.quote, suggested: (prev?.suggested ?? false) || n.suggested });
}
const list = [...seen.values()];

// Fixed slots on each ring (angles in screen degrees, 0 = right, clockwise; the front of a ring
// is the bottom of the screen). Picked so no chip lands on the target's name, on another ring's
// chip, or on the You node; the outer ring keeps off the left, where You sits. People take
// slots in the product's golden-angle fill order (Jordan, the first arrival, lands at 335).
const slots = (angles: number[]): Slot[] => angles.map(angle => ({ x: 0, y: 0, angle }));
const ANGLES = { linked: [0, 35, 145, 205, 335], org: [110, 168, 270] };
const order = { linked: fillOrder(slots(ANGLES.linked)), org: fillOrder(slots(ANGLES.org)) };
const used = { linked: 0, org: 0 };

export const PEOPLE = list.map((p, i) => {
  const angle = ANGLES[p.ring][order[p.ring][used[p.ring]++ % ANGLES[p.ring].length]];
  return { ...p, i, angle: (angle * Math.PI) / 180 };
});
export const JORDAN = PEOPLE.find(p => p.suggested)!;

// Ring-local position (ring lies in the XZ plane; +z = front = lower on screen once tilted).
// Mirrored left-right from the product, so the first arrival (the suggested friend) lands
// upper-left, on the way from You to the target, and the path reads left to right.
export const ringPos = (ring: "linked" | "org", a: number, r: number = R[ring]) => [-r * Math.cos(a), 0, r * Math.sin(a)] as const;

// The talking point and its proof, from the ranked path's messages (demo-phase2 fixture).
export const TALK = { point: "Her Creator Week 2025 panel on brand-creator trust",
  quote: JORDAN.quote, url: "creatorweek.example/2025/panels" };

// DOM labels live on the slide layer (crisp text); the scene positions them every frame.
export const labelEls: Record<string, HTMLDivElement | null> = {};
export const STREAM = { delay: 0.7, gap: 0.14 };                     // s2: when each person arrives (s)
