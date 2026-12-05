# Devlog

Newest entries at the top. Short is fine. Good entries double as Build in Public material, so mark anything that would make a good clip or screenshot with 📸.

**Template**

```
## Sat Dec 5, 7:40 PM — <name>
**Did:** what got done (link issues: #13)
**Numbers:** timings, edge counts, rejection rate, token use — anything measured
**Broke / learned:** surprises, bugs, things that didn't work
**Next:** what you're doing next
📸 (optional) clip or screenshot idea
```

---

## Sat Dec 5, 1:10 PM — Tim: scaffold (#1)
**Did:** Next.js 15 app at the repo root with the full contracts (`lib/types.ts`, `lib/events.ts`), zod schemas, lazy env, in-memory cache, registry, SSE helpers, step contract and test ctx, plus mock streams for phase 1, phase 2 and the demo card (#1).
**Numbers:** 29 unit tests. Phase-1 fixture: 67 events, 25 `person.near` (7 org ring), `research.done` at 61 s. Phase 2 reproduces the 05 worked example (0.86 / 0.62 / 0.33).
**Broke / learned:** `npm i -D typescript` now installs TypeScript 7; Next 15 expects 5, so it's pinned to `^5`. `lib/schemas.ts` fails to compile if a zod schema drifts from the TS contracts. `next dev` overwrites the `next build` output in `.next`, so build again before `npm start`.
**Next:** #2 spike harness; #10 once this merges.

---

## Sat Dec 5, 10:30 AM — spec v3 and issues

**Did:**
- Two critical review passes on the plan ([plan-compare.html](plan-compare.html) has the first one). Moved to the **v3 recognition flow**: research the target's side, stream the people around them, and let the user tap who they know (D14–D27 in DECISIONS.md).
- Rewrote `dev/docs/` for v3 and created 34 scoped GitHub issues plus a pinned tracker, grouped into milestones M1–M4.
- Hosting is now one Railway instance with a volume (Path Cards must open on phones; the mic needs HTTPS).

**Biggest open risk:** do people actually recognise anyone near their target? The spike (#2) measures it on 10 real goals by **1 PM**.

**Next:** #1 scaffold, and #2 spike in parallel. Ask the mentor for the full theme.

---

## Sat Dec 5, morning — planning

**Did:**
- Wrote the build plan and technical design (v2); exported them to markdown in `dev/docs/` (7 files + 4 diagrams).
- Resolved 13 gaps and conflicts in the original design (D1–D13).
- Set up `dev/` with AGENTS.md / CLAUDE.md, the backlog, this log, DECISIONS.md, SETUP.md and env.example.
