// Layout of the architecture slide (1920x1080). Left: headline and one body line per step.
// Right: a vertical spine, the run from top to bottom: input, eight steps, the verify.ts gate,
// the outputs.

export const SPINE_X = 1064;          // the spine hairline
export const TEXT_X = 1104;           // step names
export const CHECK_X = 1380;          // "✓ quote-checked" labels

export const Y = {
  input: 220,
  phase1: 282,
  steps: [332, 390, 448, 506, 618, 676, 734, 792],
  phase2: 568,
  gate: 860,
  out: 966,
};

// Camera push toward the gate (s2).
export const PUSH = { scale: 1.5, ox: 1500, oy: Y.gate };
// Where a row at y lands during the push; rows pushed into the top band are hidden.
export const pushedY = (y: number) => PUSH.oy + (y - PUSH.oy) * PUSH.scale;

// The eight steps (lib/steps/index.ts: PHASE1, PHASE2). The model drafts in every one (each
// calls llm()); `check` is where code then governs what it drafted, verified in lib/:
//   Profile  style samples kept only if verifyQuote finds them on her pages (1-profile.ts)
//   Targets  deterministic pick and scoring from candidates and scores (3-targets.ts, D41)
//   Orbit    every link through the verify.ts gate (4-orbit.ts, extract.ts)
//   Rank     paths scored in code, fit x weakest link; the model adds a reason (6-rank.ts)
//   Messages messages.lint.ts, then deterministic repairMessages (messages.ts, D38)
//   Fallback a step whose url wasn't given to the model is dropped (8-fallback.ts)
// Spec (cleaned up in code, but no hard check) and Notes (voice-note parse) carry no check.
export const STEPS: { name: string; check?: string }[] = [
  { name: "Profile", check: "quote-checked" }, { name: "Spec" }, { name: "Targets", check: "scored in code" },
  { name: "Orbit", check: "quote-checked" }, { name: "Notes" }, { name: "Rank", check: "scored in code" },
  { name: "Messages", check: "linted" }, { name: "Fallback", check: "links checked" },
];

// The user's taps loop from the outputs back up into phase 2.
export const LOOP = `M${SPINE_X - 16} ${Y.out} C${SPINE_X - 60} ${Y.out} ${SPINE_X - 72} ${Y.out - 14} ${SPINE_X - 72} ${Y.out - 50} `
  + `L${SPINE_X - 72} ${Y.phase2 + 40} C${SPINE_X - 72} ${Y.phase2 + 8} ${SPINE_X - 60} ${Y.phase2} ${SPINE_X - 20} ${Y.phase2}`;
