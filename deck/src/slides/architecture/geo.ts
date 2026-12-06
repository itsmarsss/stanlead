// Layout of the architecture diagram, in 1920x1080 slide pixels. One place for every box and
// edge so the DOM nodes, the SVG connectors and the packet paths always line up.

export const SRV = { x: 430, y: 330, w: 920, h: 450 };
export const CY = SRV.y + SRV.h / 2 + 10;                // the spine's centre line (565)

export const INPUT = { x: 60, y: CY - 135, w: 290, h: 270 };
export const GATE = { x: 1440, top: SRV.y + 20, bot: SRV.y + SRV.h - 20 };   // verify.ts
export const OUT = { x: 1530, w: 330 };
export const RES = { y: CY - 65, h: 130 };               // s0..s2: one "Results" node
export const OUTS = [                                    // s3: three outputs
  { y: SRV.y, h: 130 },
  { y: CY - 65, h: 130 },
  { y: SRV.y + SRV.h - 130, h: 130 },
];

// The eight steps (lib/steps/index.ts: PHASE1, PHASE2). `ai`: the model does the main work
// (llm() drafts it, code checks it). Rank is scored in code (fit x weakest link, 6-rank.ts);
// the model only adds a one-line reason.
export const STEPS = [
  { name: "Profile", ai: true }, { name: "Spec", ai: true }, { name: "Targets", ai: true }, { name: "Orbit", ai: true },
  { name: "Notes", ai: true }, { name: "Rank", ai: false }, { name: "Messages", ai: true }, { name: "Fallback", ai: true },
];

export const CHIP = { w: 204, h: 100, gap: 16, pad: 28 };
export const ROW_Y = [SRV.y + 140, SRV.y + 310];          // chip tops, phase 1 and phase 2
export const PHASE_DY = 48;                               // phase label sits this far above its chips
export const chipX = (i: number) => SRV.x + CHIP.pad + (i % 4) * (CHIP.w + CHIP.gap);
export const chipCX = (i: number) => chipX(i) + CHIP.w / 2;
export const rowCY = (r: number) => ROW_Y[r] + CHIP.h / 2;

export const CACHE = { y: 836, h: 76 };
export const PROV = { y: 952, h: 70 };
export const PROVIDERS = ["OpenRouter LLM", "Web search", "Page reads"];
export const PROV_W = (SRV.w - 2 * 20) / 3;
export const provX = (i: number) => SRV.x + i * (PROV_W + 20);

const R = SRV.x + SRV.w, L = SRV.x;
const LOOP_Y = 286, LOOP_X = 1000;
// Edges (SVG path data).
export const P = {
  in: `M${INPUT.x + INPUT.w} ${CY} H${L}`,
  outA: `M${R} ${CY} H${GATE.x - 8}`,
  outB: `M${GATE.x + 8} ${CY} H${OUT.x}`,
  // Proposals leave the pipeline from three heights and converge on the gate.
  prop: [rowCY(0), CY, rowCY(1)].map(y => `M${R} ${y} C${R + 40} ${y} ${GATE.x - 50} ${CY} ${GATE.x - 8} ${CY}`),
  // s3: fan out from the gate to the three outputs.
  fan: OUTS.map(o => { const y = o.y + o.h / 2; return `M${GATE.x + 8} ${CY} C${GATE.x + 50} ${CY} ${OUT.x - 50} ${y} ${OUT.x} ${y}`; }),
  // s3: the user's taps come back from the web app (POST /know) into phase 2.
  loop: `M${OUT.x + OUT.w / 2} ${OUTS[0].y} C${OUT.x + OUT.w / 2} ${LOOP_Y} ${OUT.x + 60} ${LOOP_Y} ${OUT.x - 40} ${LOOP_Y} L${LOOP_X + 40} ${LOOP_Y} C${LOOP_X} ${LOOP_Y} ${LOOP_X} ${LOOP_Y + 10} ${LOOP_X} ${SRV.y - 14}`,
  loopEnd: { x: LOOP_X, y: SRV.y - 12 },
  cacheUp: [0.2, 0.5, 0.8].map(f => { const x = SRV.x + SRV.w * f; return `M${x} ${SRV.y + SRV.h} V${CACHE.y}`; }),
  provUp: [0, 1, 2].map(i => { const x = provX(i) + PROV_W / 2; return `M${x} ${PROV.y} V${CACHE.y + CACHE.h}`; }),
};

// When, as a fraction of a row sweep, chip k of that row lights.
export const chipT = (k: number) => (chipCX(k) - (SRV.x + 40)) / (SRV.w - 80);
