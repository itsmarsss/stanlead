// Layout of the architecture diagram, in 1920x1080 slide pixels. One place for every box and
// edge so the DOM nodes, the SVG connectors and the packet paths always line up.

export const CY = 580;                                   // the spine's centre line

export const INPUT = { x: 120, y: 466, w: 290, h: 228 };
export const SRV = { x: 520, y: 380, w: 740, h: 400 };
export const GATE = { x: 1384, top: 404, bot: 756 };     // verify.ts, between server and results
export const OUT = { x: 1500, w: 300 };
export const RES = { y: CY - 58, h: 116 };               // s0..s2: one "Results" node
export const OUTS = [                                    // s3: three outputs
  { y: 384, h: 116 },
  { y: CY - 58, h: 116 },
  { y: 660, h: 116 },
];

// The eight steps (lib/steps/index.ts: PHASE1, PHASE2). `ai`: the model does the main work
// (llm() drafts it, code checks it). Rank is scored in code (fit x weakest link, 6-rank.ts);
// the model only adds a one-line reason.
export const STEPS = [
  { name: "Profile", ai: true }, { name: "Spec", ai: true }, { name: "Targets", ai: true }, { name: "Orbit", ai: true },
  { name: "Notes", ai: true }, { name: "Rank", ai: false }, { name: "Messages", ai: true }, { name: "Fallback", ai: true },
];

export const CHIP = { w: 162, h: 84, gap: 12, pad: 28 };
export const ROW_Y = [508, 660];                          // chip tops, phase 1 and phase 2
export const chipX = (i: number) => SRV.x + CHIP.pad + (i % 4) * (CHIP.w + CHIP.gap);
export const chipCX = (i: number) => chipX(i) + CHIP.w / 2;
export const rowCY = (r: number) => ROW_Y[r] + CHIP.h / 2;

export const CACHE = { y: 830, h: 64 };
export const PROV = { y: 930, h: 62 };
export const PROVIDERS = ["OpenRouter LLM", "Web search", "Page reads"];
export const provX = (i: number) => SRV.x + i * ((SRV.w - 2 * 20) / 3 + 20);
export const PROV_W = (SRV.w - 2 * 20) / 3;

const R = SRV.x + SRV.w, L = SRV.x;
// Edges (SVG path data).
export const P = {
  in: `M${INPUT.x + INPUT.w} ${CY} H${L}`,
  outA: `M${R} ${CY} H${GATE.x - 8}`,
  outB: `M${GATE.x + 8} ${CY} H${OUT.x}`,
  // Proposals leave the pipeline from three heights and converge on the gate.
  prop: [rowCY(0), CY, rowCY(1)].map(y => `M${R} ${y} C${R + 60} ${y} ${GATE.x - 70} ${CY} ${GATE.x - 8} ${CY}`),
  // s3: fan out from the gate to the three outputs.
  fan: OUTS.map(o => { const y = o.y + o.h / 2; return `M${GATE.x + 8} ${CY} C${GATE.x + 60} ${CY} ${OUT.x - 60} ${y} ${OUT.x} ${y}`; }),
  // s3: the user's taps come back from the web app (POST /know) into phase 2.
  loop: `M${OUT.x + OUT.w / 2} ${OUTS[0].y} C${OUT.x + OUT.w / 2} ${300} ${OUT.x + 40} ${300} ${1340} ${300} L${1040} ${300} C${960} ${300} ${960} ${330} ${960} ${SRV.y - 14}`,
  cacheUp: [700, 890, 1080].map(x => `M${x} ${SRV.y + SRV.h} V${CACHE.y}`),
  provUp: [0, 1, 2].map(i => { const x = provX(i) + PROV_W / 2; return `M${x} ${PROV.y} V${CACHE.y + CACHE.h}`; }),
};

// When, as a fraction of a row sweep, chip k of that row lights.
export const chipT = (k: number) => (chipCX(k) - (SRV.x + 40)) / (SRV.w - 80);
