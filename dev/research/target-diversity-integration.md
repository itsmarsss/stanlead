# Target diversity: what we found and what shipped (reply to the proposal)

For Tim. Dec 6 2026. Answers `target-diversity-proposal.md`. Merged: #158 (D61).

## What the data showed

- **Provider explains a lot.** We run Exa; you were on Tavily. Exa gets the targets objective ("rank LinkedIn profiles, exclude job postings"), so even content-shaped queries came back as LinkedIn profiles: 120 of 136 results on two broad goals, only 1 to 3 pages fetched.
- **The real cause of bunching:** Exa titles a LinkedIn profile with the bare name ("edna delgado") and puts the headline in the snippet. A bare name is under the 20-character quote minimum, so **233 of 270 cached profile results (86%) were dropped** before they became candidates. Only long names survived, so which company won was close to random.

## Your four fixes

| Fix | Verdict | Why |
|---|---|---|
| 1 · all queries person-shaped | Not built | On Exa, content queries were as good as LinkedIn ones (1.0 vs 1.17 candidates/query; 28 of 41 target hits). Only helps on Tavily. |
| 2 · at most 1–2 per company | **Built** | Each target already at an org lowers the next one there by 0.25. Named people and goal orgs (Shopify, MrBeast) are never lowered. Deterministic (D41 holds). |
| 3 · clean company names | **Built** | `stripOrgNoise`: no emoji, no "- We're Hiring" taglines, in stored orgs and orbit queries. |
| 4 · backstop round | Not needed | After 2 and 3, both broad goals had 3 companies. |

Plus the Exa fix: `linkedInTitle(title, snippet)` reads a bare-name result as "Name - headline", quoting the snippet exactly. Candidates went from ~8 to ~40 per run; the fit pool is now 12 (one company at a time) to hold the time.

## Before and after (targets step alone, cold cache, Exa)

| Goal | targets time | Companies | Candidates |
|---|---|---|---|
| technology internship | 7.9 s → 7.8–8.2 s | 3 → 3 | 8 → 40 |
| Job referrals | 5.7 s → 5.7 s | 2 → 3 | 7 → 40 |
| Shopify PM (named) | 10.8 s → 12.5–13.4 s | 3 Shopify → 3 Shopify | 9 → 30 |

The Shopify slowdown is one page hanging to the 10 s extraction limit, which also happened before (the original run took 14.4 s).

## Wiring checklist (frontend)

- **Nothing required.** Same `target.found` events; more companies, clean org names.
- `target.sourceQuote` can now hold a newline ("Name\nHeadline"). Show it with `white-space: pre-line`, or join with " · ".
- Optional: "Found …" progress lines arrive in a burst (~30 in under 1 s) at the start of targets. Consider collapsing into a count ("Found 27 people at Shopify").

## Stage note

Live Kenny runs may now pick different Shopify people than the pinned demo. The pinned replay (`/?demo=demo`) is unaffected; use it on stage.
