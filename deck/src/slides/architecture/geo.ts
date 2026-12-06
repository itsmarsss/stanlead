// Layout of the architecture block diagram (1920x1080). Left to right: input, the eight steps in
// two phase rows, the gate, three outputs. The cache sits under the pipeline; the user's taps loop
// from the web app over the top and back into phase 2.

export const INPUT = { x: 164, y: 446, w: 180, h: 196 };
export const BLOCK = { w: 241, h: 130, gap: 28 };
export const PIPE_X = 372;
export const ROW_Y = [446, 642];
export const PHASE_Y = [404, 600];                       // phase captions above each row
export const bx = (i: number) => PIPE_X + (i % 4) * (BLOCK.w + BLOCK.gap);
export const by = (i: number) => ROW_Y[i < 4 ? 0 : 1];
export const PIPE_R = bx(3) + BLOCK.w;                   // 1420
export const rowCY = (r: number) => ROW_Y[r] + BLOCK.h / 2;

export const GATE = { x: 1446, w: 12, top: ROW_Y[0], bot: ROW_Y[1] + BLOCK.h };
export const OUT = { x: 1490, w: 286, h: 90, ys: [446, 564, 682] };
export const CACHE = { x: PIPE_X, y: 830, w: PIPE_R - PIPE_X, h: 72 };

// s2's camera push, kept inside the content area (x 144–1776, below the headline, above y 1016).
export const PUSH = { scale: 1.04, ox: INPUT.x, oy: 609 };   // anchored on the left edge; the outputs are hidden at s2

// The eight steps (lib/steps/index.ts: PHASE1, PHASE2). `does` is the model's job in the step
// (the headers of lib/steps/*.ts); `check` is where code then referees it:
//   Profile  style samples kept only if verifyQuote finds them on her pages (1-profile.ts)
//   Targets  deterministic pick and scoring from candidates and scores (3-targets.ts, D41)
//   Orbit    every link through verify.ts (4-orbit.ts, extract.ts)
//   Rank     paths scored in code, fit x weakest link; the model adds a reason (6-rank.ts)
//   Messages messages.lint.ts, then deterministic repairMessages (messages.ts, D38)
//   Fallback a step whose url wasn't given to the model is dropped (8-fallback.ts)
// Spec (cleaned up in code, no hard check) and Notes (voice-note parse) carry no check.
export const STEPS: { name: string; does: string; check?: string }[] = [
  { name: "Profile", does: "reads her page", check: "quote-checked" },
  { name: "Spec", does: "picks the roles" },
  { name: "Targets", does: "finds targets", check: "code-scored" },
  { name: "Orbit", does: "proposes links", check: "quote-checked" },
  { name: "Notes", does: "parses notes" },
  { name: "Rank", does: "explains why", check: "code-scored" },
  { name: "Messages", does: "writes the ask", check: "linted" },
  { name: "Fallback", does: "plans next steps", check: "links checked" },
];

export const OUTPUTS = ["Web app", "Text StanLead", "Path Card"];

const LOOP_Y = 384, LOOP_X = 148, R = 18;
const webX = OUT.x + OUT.w / 2;
// Arrows: [path, arrowhead tip x, tip y, direction].
export type Arrow = { d: string; tip: [number, number]; dir: "r" | "u" };
const h = (x1: number, x2: number, y: number): Arrow => ({ d: `M${x1} ${y} H${x2}`, tip: [x2, y], dir: "r" });

export const ARROWS = {
  input: h(INPUT.x + INPUT.w + 6, PIPE_X - 6, rowCY(0)),
  steps: [0, 1, 2, 4, 5, 6].map(i => h(bx(i) + BLOCK.w + 6, bx(i + 1) - 6, rowCY(i < 4 ? 0 : 1))),
  toGate: [0, 1].map(r => h(PIPE_R + 6, GATE.x - 6, rowCY(r))),
  fan: OUT.ys.map(y => {
    const y0 = (GATE.top + GATE.bot) / 2, y1 = y + OUT.h / 2, x0 = GATE.x + GATE.w + 6, x1 = OUT.x - 6;
    return { d: `M${x0} ${y0} C${x0 + 20} ${y0} ${x1 - 20} ${y1} ${x1} ${y1}`, tip: [x1, y1], dir: "r" } as Arrow;
  }),
  cache: [bx(4) + BLOCK.w / 2, bx(6) + BLOCK.w / 2].map(x =>
    ({ d: `M${x} ${CACHE.y - 6} V${ROW_Y[1] + BLOCK.h + 6}`, tip: [x, ROW_Y[1] + BLOCK.h + 6], dir: "u" } as Arrow)),
  // The user's taps: up from the web app, over the top, down the left edge, into Notes.
  loop: {
    d: `M${webX} ${OUT.ys[0] - 6} V${LOOP_Y + R} Q${webX} ${LOOP_Y} ${webX - R} ${LOOP_Y} H${LOOP_X + R} ` +
      `Q${LOOP_X} ${LOOP_Y} ${LOOP_X} ${LOOP_Y + R} V${rowCY(1) - R} Q${LOOP_X} ${rowCY(1)} ${LOOP_X + R} ${rowCY(1)} H${PIPE_X - 6}`,
    tip: [PIPE_X - 6, rowCY(1)], dir: "r",
  } as Arrow,
};
export const LOOP_LABEL = { x: 1000, y: LOOP_Y - 40 };

export const chevron = ({ tip: [x, y], dir }: Arrow) =>
  dir === "r" ? `M${x - 9} ${y - 7} L${x} ${y} L${x - 9} ${y + 7}` : `M${x - 7} ${y + 9} L${x} ${y} L${x + 7} ${y + 9}`;
