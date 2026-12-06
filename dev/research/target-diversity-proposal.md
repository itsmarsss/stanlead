# Targets bunch on one company: widen them without adding load time

For Kenny. Written Dec 6 2026, from Tim's local runs. Nothing below is built yet. This is a follow-up to `orbit-coverage-proposal.md` and your `orbit-coverage-integration.md`.

**The constraint (from Tim):** results should cover a wider range, but the run must not take longer.

## What we saw

Every one of Tim's last six runs landed its targets on one or two companies:

| Run | Goal | Target orgs |
|---|---|---|
| `r_e6082803dd86` | technology internship | Datadog 🐶, Datadog |
| `r_cbb7d407ebf7` | internships in software | Atlassian, Atlassian, Supabase |
| `r_70d97f3cec7f` | shopify internship | Shopify ×3 (named, fine) |
| `r_ad2ecb84e161` | Job referrals | HubSpot ×3 |
| `r_eb20437f5bd0` | internship experiences | HubSpot ×3 |

## Why: `r_e6082803dd86` traced

1. **The spec was broad, which is right.** It had 5 roles and 10 `exampleOrgs` (Datadog, HubSpot, Twilio, Atlassian, GitLab, MongoDB, Okta, Squarespace, Asana, Elastic).
2. **Only 2 of the 8 `spec.queries` look for people** (`site:linkedin.com/in "university recruiter" "Datadog"` and the same for HubSpot). The other 6 look for content: `"university recruiting" team Twilio internship program`, `Elastic "head of engineering" intern program blog`, and so on. Those return job boards and internship guides (extern.com, careerbadger, getsmartresume, opportunitiesforyouth), which name nobody.
3. **Only the Datadog people search returned people.** The step found 2 candidates, both at Datadog, and nothing pushed for spread.
4. **The company name wasn't cleaned.** `Datadog 🐶` came from Roksana's LinkedIn headline. It became her `org` and went into every orbit search around her (`"Roksana Rozek" "Datadog 🐶"`, `site:linkedin.com/in "Datadog 🐶"`), which narrowed them further. Vlada's title arrived as "Senior Technical Recruiter @ Datadog - We're Hiring!".
5. **Tim's setup was on Tavily** (`SEARCH_PROVIDER=tavily`, no fallback). It's now on Exa with Tavily as the fallback. Please confirm which provider you run. If it's Exa, that alone explains why your results look more open-ended with the same code.

## Where the time goes today

The targets step took about 16s (t ≈ 13s to 29s). Most of it was fetching the article and job-board pages and running `people` extraction (haiku) on each. That work produced no targets. LinkedIn results are snippet-only (`SNIPPET_ONLY_DOMAINS`, D17), so they skip both the fetch and the full-page extraction.

## Fixes, all at the same time budget or less

### 1. Swap the content searches for people searches (same count, likely faster)

- Keep 8 target searches, but make each one person-shaped: `site:linkedin.com/in "<role>" "<org>"`.
- Spread them across 4 or 5 of the `exampleOrgs`, rotating roles, instead of tying one content search to each company.
- For a broad goal (no `namedTargets`, `mustHave` empty), make 1 or 2 of the 8 role-only: `site:linkedin.com/in "university recruiter" software`. That finds people outside the 10 companies the model guessed.
- **Cost:** the same number of searches, fewer page fetches and fewer extraction calls, so the step should get shorter.
- **Touches:** the spec prompt (`lib/prompts/spec.ts`) or wherever `spec.queries` is built or post-processed, and `lib/steps/3-targets.ts`.

### 2. At most 1 or 2 targets per company, in the pick

- When choosing the final `TARGETS` (3), allow at most 1, or 2 if fit is close, per normalised org.
- Fall back to a second from the same company only if no other company has a candidate above the fit floor.
- **Cost:** none; it's selection logic. **Touches:** the targets pick and scoring in `lib/steps/3-targets.ts`.

### 3. Clean company names when they're parsed

- Strip emoji and pictographs, and cut headline extras ("- We're Hiring!", "| …", anything after " @ " once the org is found) before `org` is stored on a `Person` or `Target`.
- **Cost:** none. It also makes every later orbit search hit better.
- **Touches:** org parsing in `lib/linkedin.ts`, and `normOrg` in `lib/people.ts` and `headlineOrgs` in `lib/steps/extract.ts`. Unit-test it with "Datadog 🐶" and "Senior Technical Recruiter @ Datadog - We're Hiring!".

### 4. A capped backstop round, only when every target is from one company

- If, after the first round, every candidate shares one company, run one more parallel batch: people searches for 2 or 3 untried `exampleOrgs`.
- Hard cap of about 3s. Snippet-only, no fetches.
- With fix 1 in place this should almost never fire. Searches already run in parallel, so a wider first round costs about as long as its slowest search, not the number of searches.
- **Touches:** `lib/steps/3-targets.ts`.

## How to check it doesn't add time

- `stepTimings.targets` is already recorded per run.
- Compare before and after on 2 or 3 goals (for example "technology internship", "Job referrals", one named-company goal).
- Each live run costs about 280k tokens, so check with Tim before running them.
- Pass criteria:
  - `stepTimings.targets` the same or lower;
  - targets from at least 2 companies on broad goals;
  - a named-company goal like "Shopify internship" still keeps all its targets at Shopify (fix 2 must not break named orgs or `mustHave`).

## Suggested order

1. Fix 3, which is tiny and pure.
2. Then 1 and 2 together.
3. Then 4, only if the measurements still show bunching.
