// Slide 10 numbers that aren't in content/numbers.ts. Each one is measured or read from code,
// and names its source. Live numbers (goal → people, cost, Text Bridge) come from numbers.ts.

// scripts/doctor.ts: check names as the doctor prints them. Local checks have no timing.
export const doctorLocal = ["Env (required)", "Database", "Disk", "Pinned \"demo\" run"];

// dev/DEVLOG.md, "Sun Dec 6 — demo doctor, warm-up and run resilience", Numbers:
// "doctor on the dev laptop: 1.5 s, search 467 ms, fast 676 ms, strong 766 ms, page 612 ms, Jina 1479 ms".
export const doctorLive = [
  { name: "Search", ms: 467 },
  { name: "LLM fast", ms: 676 },
  { name: "LLM strong", ms: 766 },
  { name: "Page fetch", ms: 612 },
  { name: "Jina", ms: 1479 },
];
export const doctorTotalSecs = 1.5;          // same DEVLOG entry

// Phase-1 step time limits: lib/steps/1-profile.ts (8_000), 2-spec.ts (12_000),
// 3-targets.ts (STEP_MS 24_000), 4-orbit.ts (TIMEOUT_MS 40_000). lib/runner.ts runStep keeps a
// timed-out step's partial results ("timeout or research stopped: keep what we have").
export const budgetsSecs = [8, 12, 24, 40];

// The fallback chain: dev/demo/demo-day-checklist.md "If things break" (live run errors → Use
// cached demo, components/screens/ErrorScreen.tsx → /?mock=1 recorded streams, "say it's mock data").

// eval/checks.ts: blocking output checks, by their printed names (shortened where noted).
export const evalChecks = [
  "Edges re-verified",                       // "Edges re-verified (acceptEdge)"
  "Org evidence re-verified",
  "Target sources re-verified",
  "Shared places re-verified",
  "Path Cards (frozen payload)",
];

// Tests: README "921 tests across 73 files"; `grep -rE "^\s*(it|test)\("` over *.test.ts on this
// branch counts 931 in 76 files. Shown as "900+" since pitch.md says re-run before quoting exact.
export const testsFloor = 900;

// pitch.md "Numbers we can say": "about three to four cents" ($0.025–0.036 per fresh run, DEVLOG
// Sat Dec 5, 11:55 PM). Shown as the spoken range.
export const costCents = { lo: 3, hi: 4 };
