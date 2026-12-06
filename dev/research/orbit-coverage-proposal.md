# Why runs come back thin, and four backend fixes

For Kenny. Written Dec 6 2026, from run `r_cbb7d407ebf7` ("internships in software").
Nothing below is built yet. The frontend changes are already on main.

## What the user saw

- Sources checked showed **61 pages read, 2 links verified, 3 rejected**.
- The orbit page had **3 targets, 2 people near any of them** (both near Katie Anderson, both from LinkedIn snippets), and no suggestions.
- The run's snapshot holds 14 people in all. Most of them are targets that weren't kept, or people the user had already named.

## Where the 68 seconds of research went

| Step | Time | What happened |
|---|---|---|
| targets | ~13s to 29s | About 20 pages, mostly job boards and internship guides (extern.com, careerbadger, a HubSpot careers page). It found 6 candidates and kept 3. |
| orbit | ~29s to 68s | It hit `TIMEOUT_MS = 40_000` in `lib/steps/4-orbit.ts`. |

What happened inside orbit:

1. **Most of the user's own budget went to pairwise searches with nothing to find.** The user named 4 people. Each was searched against every target and org, for example `"Kenny Wu" "Atlassian"` and `"Jack Le" "Tanushree Pawar"`. That is about 22 searches, and none came back with a page naming both.
2. **Namesakes ate the target pages, which is correct.** These were all tagged `skip:other-person`:
   - "Katie Anderson": kbjanderson.com, industryweek, findleansolutions (a lean-management author);
   - "Stephen Denham": three LinkedIn profiles and truepeoplesearch;
   - "Tanushree Pawar": two other LinkedIn profiles.
3. **Names were extracted but never surfaced.** Several orbit LLM calls returned large outputs: 862, 820, 825, 785 and 659 output tokens, for example on `events.atlassian.com/team25/sessions`. That is roughly 10 to 25 names each. Yet only 3 rejections were recorded, so most of those names were dropped **silently**. In `extractPage` / `onOrg` (`lib/steps/extract.ts`), the silent drops are:
   - `orgRing` is false for the page (`allowOrgRing` is off, or the focal person has no org), so `org = []` and org-ring names vanish;
   - `capOrg` keeps 12 per page (`MAX_ORG_PER_PAGE`);
   - `!hasFullName(name) && !handle` returns with nothing logged.
4. **The A side gave nothing.** `steric-tsui.com` failed after 17.7s. Both LinkedIn URLs were `skip:not-about-a`. The two `orbit:a` searches came from cache and gave no links. With no A-side links there are no "We think you know them" suggestions.

## Proposed fixes, cheapest first

### 1. Log every dropped name (debug only, no behaviour change)

- Emit a `debug` event with `tag: "drop:<reason>"` (`no-org-ring`, `cap`, `no-full-name`, `focal`, `is-a`) wherever `extractPage` and `onOrg` return without a near or a reject.
- This shows where names go before we change anything else.
- **Touches:** `lib/steps/extract.ts` only. No contract change.

### 2. Surface unverified candidates in the list

- Today a name either passes verification or disappears. Instead, keep the org-ring names that failed only the org check, or were cut by `capOrg`, as **candidates**.
- The UI would show them at the bottom of "Tap anyone you know" with an "unverified" label. They are never used in a path unless the user taps them, and tapping one still runs the normal known-name check.
- This keeps "no invented connections": a candidate is a name with a quote from a real page, shown as unverified, never as a link.
- **This needs a decision first.** AGENTS.md rule 1 says every org-ring entry passes the org-evidence check before it's shown. Showing candidates means writing a DECISIONS.md entry that says unverified names may be listed, clearly labelled, but never drawn, scored or put in a path. If that's a no, do 1 and 3 only.
- **Touches:**
  - an additive `Near.ring` value (for example `"seen"`) or a new `person.seen` event (contract change, so show the diff first);
  - `lib/steps/extract.ts`;
  - the frontend (`peopleRows` already lists "found" people last, so this is small).

### 3. Spend the time where it's coming up short

- If, by halfway through `TIMEOUT_MS`, a target has fewer than about 3 people near it, extend that target's page budget once, say by 20s and 6 pages.
- Cap the pairwise known-name searches: 4 names × 3 targets × 2 queries is about 24 searches. Run each name against the org once, not against each target name as well, unless the org search found something.
- **Touches:** `lib/steps/4-orbit.ts` (budgets and timeout) and `lib/queue.ts`.

### 4. A fallback fetch for the user's own site

- `steric-tsui.com` failed on the direct fetch after 17.7s, and no other fetcher was tried.
- For A's own links, retry through the jina reader (it's already used elsewhere) with a short timeout before giving up.
- **Touches:** `lib/steps/aside.ts` or the fetch helper.

## Suggested order

1. Ship 1 first. It's an hour of work and tells us how much 2 would recover.
2. Then 2 (the visible win).
3. 3 and 4 are tuning.
