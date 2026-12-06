// Slide 13 (backup) numbers that aren't in content/numbers.ts. Each one is measured, read from
// code or copied from real output, and names its source. Live numbers (goal → people, cost,
// Text StanLead) come from numbers.ts.

// scripts/doctor.ts: check names as the doctor prints them (it prints Pinned "<label>"; the default label is "demo").
export const doctorLocal = ["Env (required)", "Database", "Disk", "Pinned \"demo\""];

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

// The backup chain: dev/demo/demo-day-checklist.md "If things break" (live run errors → Use
// cached demo, components/screens/ErrorScreen.tsx → /?mock=1 recorded streams).

// Offline eval, verbatim lines from `pnpm eval --no-report`, run in this worktree on Dec 6
// (fake world, fake network, free; its numbers are SYNTHETIC). Exit code 0.
export const evalPass = {
  caught: ["model audit caught 1 bad model output:", "[fallback] link not in the prompt: https://made-up.example/team"],
  summary: "Summary (SYNTHETIC): 10 edges re-verified, 0 blocking failures, 8 bad model outputs caught",
  verdict: "PASS: every link, receipt and card checked is backed by its source.",
};

// `pnpm eval --corrupt --no-report`, same day. --corrupt overwrites one cached page after the run
// (eval/harness.ts corruptOnePage; eval/run.ts: "so the edge check must fail"). Verbatim lines,
// first goal (fake-1); exit code 1. The names are the synthetic fixture's.
export const evalCorrupt = {
  overwrote: "--corrupt: overwrote the cached page https://podcast.example/ep12",
  check: { name: "Edges re-verified (acceptEdge)", checked: 5, failed: 2 },
  fails: [
    "FAIL Sam Okafor – Dev Rao: quote_not_found on https://podcast.example/ep12",
    "FAIL Dev Rao – Kay Brooks: quote_not_found on https://podcast.example/ep12",
  ],
  verdict: "FAIL: something the run would show isn't backed by its source.",
  exit: "Command failed with exit code 1.",
};

// Eval breadth: eval/checks.ts defines 28 checks (28 result("…") calls), and the offline run
// prints all 28 per goal: links, author matches, places, offers, cards, messages, earn-a-link plans.
export const evalCheckCount = 28;

// Replay: lib/cache.ts keys every search, page and llm cache entry by sha256 of its canonical
// input (cacheKey); lib/llm.ts caches every text-model call (vision calls are not cached);
// lib/replay.ts re-emits a completed source run's stored events, and phase 2 replays when the
// taps match. Hence "text-model call" and "a saved run replays exactly".

// Tests:`pnpm test` on main plus the deck, Dec 6: 1,422 tests in 112 files, all passing (the
// lead's run; README's "921 tests across 73 files" predates it).
export const tests = { count: 1422, files: 112 };

// pitch.md "Numbers we can say": "about three to four cents" ($0.025–0.036 per fresh run, DEVLOG
// Sat Dec 5, 11:55 PM). Shown as the spoken range.
export const costCents = { lo: 3, hi: 4 };
