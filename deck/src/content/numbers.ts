// Live numbers we are allowed to say (dev/demo/pitch.md § Numbers we can say). Each is
// measured; do not invent or round others. Real runs, so never show them next to mock names.
export const live = {
  rounds: "four cold live runs, one per goal (round four, after all fixes)",
  pagesRead: 215, verified: 9, rejected: 29,          // ~3 of every 4 proposed links thrown out
  thrownOutShare: "about 3 of every 4",
  textBridgeSecs: 43.3,                                // first text → Path Card link, sim, warm cache
  textTimeline: [                                      // seconds after the first text
    { t: 0, msg: "On it. Who are you…" },
    { t: 3, msg: "Looking for who can say yes…" },
    { t: 23.5, msg: "A numbered list of people near the target" },
    { t: 30, msg: "Got it. Finding your best path…" },
    { t: 43.3, msg: "The path, things to talk about, the ask, the Path Card link" },
  ],
  goalToPeopleSecs: 60,                                // median, 4 runs at once
  costPerRun: "three to four cents",
  openerWords: { before: "91–114", after: "49–58" },
  tests: "1,041",                                      // `pnpm test` on main + deck, all passing, Dec 6 (76 files)
};
