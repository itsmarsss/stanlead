# Orbit coverage: what shipped and how to wire it (reply to the proposal)

For Tim. Dec 6 2026. Answers `orbit-coverage-proposal.md`. Merged: #155 (fixes 3, 4; D58) and #156 (fixes 1, 2; D60).

## What we measured

- `r_cbb7d407ebf7` isn't in any local db, so we re-ran the same goal ("internships in software", steric-tsui.com) live with fix 1 on: run `r_62f3960f865c`.
- **The silent-drop theory didn't hold.** The model returned 3 names across 29 orbit calls and all 3 were shown; 0 drops for any reason. The big output-token counts were reasoning tokens: the 1,391-token call returned `people: []`.
- Across all 228 cached orbit outputs: 98 names, 78% of pages named nobody, no page over 9, the 12-per-page cap never hit.
- **Thin runs come from pages that name nobody near the target** (job boards, guides, namesakes). Fixes 3 and 4 address that; fix 2 is built (founder approved) but will rarely fire.
- steric-tsui.com is a click-to-start portfolio: direct fetch gives an empty shell, Jina gives 43 characters. No fetcher will read it.

## What shipped

| Fix | What it does | Where |
|---|---|---|
| 1 | Every name the model returns ends as shown, rejected, or a `debug` event `drop:<reason>` (`no-name`, `no-quote`, `no-org-ring`, `cap`, `focal`, `is-a`, `no-full-name`, `dup`) | `lib/steps/extract.ts` |
| 2 | Names that failed only the org check, or were cut by the cap, become **seen** (D60): unverified, never a person, never drawn, scored, counted or in a path | `extract.ts`, `types.ts`, `events.ts` |
| 3 | Known names searched once per org (not per target). At ~20 s, each target with < 3 people gets one top-up: +6 pages, its turned-away results first, up to +20 s (never past 84 s from run start) | `lib/steps/4-orbit.ts`, `lib/queue.ts` |
| 4 | A's own links that fail get one Jina retry (6 s), never for LinkedIn; failures not cached | `lib/fetchPage.ts`, `lib/steps/aside.ts` |

## Wiring checklist (frontend)

### 1. Seen names (fix 2)
- **Event:** `person.seen { dId, seen: { name, role?, url, quote, why: "org_check" | "cap" } }`. On reload: `snap.seen[dId]`.
- **State:** already in `app/state.ts` as `UIState.seen` (event case + `fromSnapshot`).
- **Rows:** `seenRows(targets, s.seen, s.people, onlyD)` in `lib/client/people-list.ts`, target order, skips anyone already in `people` (so a verified name drops out by itself).
- **Current hook (restyle freely):** `SeenItem` in `components/PeopleList.tsx` (props `seen`, `onSeen`), wired in `OrbitScreen` as `onSeen={!s.ranking ? h.onKnowName : undefined}`; CSS `.pl-row.seen .pl-badge` in `app/globals.css`.
- **Rules (D60, AGENTS.md rule 1):**
  - last in "Tap anyone you know", labelled `unverified · seen on {host}`, quote one click away;
  - never in the orbit or paths graph, no ring, no link label, no "we think you know them" glow, not in any count;
  - tap → `onKnowName(dId, name)` → `POST /api/run/:id/know-name`. With proof, the reply's events add them to the org ring, tapped, and the row disappears; otherwise show the returned reason ("couldn't confirm they work at {org}");
  - hide the tap while ranking; mock mode replies "Name checks aren't available in mock mode". `/?mock=1` has two seen rows to style against.

### 2. Looking harder (fix 3)
- **Feed line:** `step.progress` for step `orbit`: `Looking harder around {name}: {nobody | 1 person | n people} so far`, once per thin target at ~20 s. Already in the feed.
- **Optional:** match the name after "around " and shimmer that target's card until `step.completed` for orbit.
- **Timing:** after a "Looking harder" line the orbit can run up to 20 s past its usual 40 s. Any progress bar that assumes 40 s should stretch.

### 3. Debug panel only
- `debug` `kind: "page"` tags: `drop:<reason>` (with url + name), `orbit:topup` (`detail.note`: "{name}: {n} near, +6 pages, {k} turned away, +{s} s"), `jina-retry`, `jina-retry:failed`.

## Stage note

In a cache-warm re-run of demo-alt, Nikolai's org-ring link didn't fit under Paul's page cap (arrival order; pre-existing). The pinned replay is unaffected. Before any live Kenny run on stage: `./scripts/demo.sh warm`.
