// Layout of the architecture slide (1920x1080). Left: headline and one body line per step.
// Right: a vertical spine, the run from top to bottom: input, eight steps, the verify.ts gate,
// the outputs.

export const SPINE_X = 1064;          // the spine hairline
export const TEXT_X = 1104;           // step names
export const ACT_X = 1290;            // what the model does in the step
export const CHECK_RIGHT = 1776;      // "✓ quote-checked" labels, right-aligned to the grid edge

export const Y = {
  input: 220,
  phase1: 282,
  steps: [332, 390, 448, 506, 618, 676, 734, 792],
  phase2: 568,
  gate: 860,
  out: 966,
};

// Camera push toward the gate (s2), clamped so nothing leaves the content area: the origin sits
// on the right grid edge (x 1776), so the gate rule still ends there, and high enough that the
// list's top lands at y 150 (out of the chrome band): oy - (oy - Y.input) * scale = 150.
const PUSH_SCALE = 1.12;   // more would push the spine into the headline's "work."
export const PUSH = { scale: PUSH_SCALE, ox: 1776, oy: (PUSH_SCALE * Y.input - 150) / (PUSH_SCALE - 1) };

// The eight steps (lib/steps/index.ts: PHASE1, PHASE2). The model drafts in every one (each
// calls llm()); `check` is where code then governs what it drafted, verified in lib/:
//   Profile  style samples kept only if verifyQuote finds them on her pages (1-profile.ts)
//   Targets  deterministic pick and scoring from candidates and scores (3-targets.ts, D41)
//   Orbit    every link through the verify.ts gate (4-orbit.ts, extract.ts)
//   Rank     paths scored in code, fit x weakest link; the model adds a reason (6-rank.ts)
//   Messages messages.lint.ts, then deterministic repairMessages (messages.ts, D38)
//   Fallback a step whose url wasn't given to the model is dropped (8-fallback.ts)
// Spec (cleaned up in code, but no hard check) and Notes (voice-note parse) carry no check.
// `does` is the model's job in the step (the step headers in lib/steps/*.ts): profile asks the
// fast model who she is; spec picks reachable decision-makers; targets reads pages through the
// people prompt; orbit proposes links from pages; notes parses voice notes; rank writes a
// one-line reason; messages writes the messages; fallback writes three public next steps.
export const STEPS: { name: string; does: string; check?: string }[] = [
  { name: "Profile", does: "reads her page", check: "quote-checked" },
  { name: "Spec", does: "picks who decides" },
  { name: "Targets", does: "finds targets", check: "scored in code" },
  { name: "Orbit", does: "proposes links", check: "quote-checked" },
  { name: "Notes", does: "parses voice notes" },
  { name: "Rank", does: "explains why", check: "scored in code" },
  { name: "Messages", does: "writes the ask", check: "linted" },
  { name: "Fallback", does: "plans next steps", check: "links checked" },
];

// The user's taps loop from the outputs back up into phase 2.
export const LOOP = `M${SPINE_X - 16} ${Y.out} C${SPINE_X - 60} ${Y.out} ${SPINE_X - 72} ${Y.out - 14} ${SPINE_X - 72} ${Y.out - 50} `
  + `L${SPINE_X - 72} ${Y.phase2 + 40} C${SPINE_X - 72} ${Y.phase2 + 8} ${SPINE_X - 60} ${Y.phase2} ${SPINE_X - 20} ${Y.phase2}`;
