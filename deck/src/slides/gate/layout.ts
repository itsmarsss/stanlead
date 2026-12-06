// Shared geometry for the gate slide: the DOM layer and the 3D scene line up through these.
// Camera z 10, fov 35 → 1 world unit ≈ 171 px; screen px = (960 + x*171, 540 - y*171).
export const PX = 171;
export const toPx = (x: number, y: number) => ({ left: 960 + x * PX, top: 540 - y * PX });
export const toWorld = (left: number, top: number) => ({ x: (left - 960) / PX, y: (540 - top) / PX });

export const GATE_TOP = 450;                       // px, centre line of the three rings
export const GY = toWorld(0, GATE_TOP).y;
export const RINGS = [-1.45, 0, 1.45];             // world x of the three checks
export const R = 0.6;                              // ring radius (world)
export const FLOOR_TOP = 690;                      // px, the rejected tray
export const FLOOR = toWorld(0, FLOOR_TOP).y;
export const PILE_X = 3.75;                        // world x, centre of the verified grid
export const COLS = [360, 960, 1560];              // px, counter columns: pages · rejected · verified

export const C = {
  purple: "#6355FF", deep: "#4D3DF2", soft: "#B5BCFF", lavender: "#EBEDFF",
  muted: "#808EB6", no: "#FF5050", mint: "#30FFB4", navy: "#131F60",
};
