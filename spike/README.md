# Spike #2: recognition yield

Throwaway script. Measures whether teammates recognise anyone in the orbit of the targets for their own goals (D14). Not imported by the app; no `lib/` dependency, no package.json (runs through `npx tsx`).

## Run

1. `cp dev/env.example .env.local` at the repo root and fill in `OPENROUTER_API_KEY`, `MODEL_FAST`, `MODEL_STRONG` and `SEARCH_API_KEY` (an **Exa** or **Tavily** key, matching `SEARCH_PROVIDER`). `JINA_API_KEY` is optional.
2. `cp spike/goals.example.json spike/goals.json` and replace every `TODO` with a real goal the teammate actually wants.
3. Run one goal with the teammate next to you: `npx tsx spike/recognition.ts --goal 1`. It prints the targets and their orbits, then asks "Know …? [y/N]" for each person and "sensible?" for each target. Omit `--goal` to run them all.
4. `npx tsx spike/summarize.ts` prints the DEVLOG table, the headline, the recommendation (07 § The spike) and which query types found recognised people.

Results go to `spike/results/<n>-<type>.json`. Raw API responses are cached in `spike/.cache/` (gitignored), so a rerun of the same goal costs nothing. Only commit results if the teammates agree; otherwise anonymise them.

**Cost:** about 40 model calls per goal (1 spec, up to 12 people extractions, 1 fit, up to 48 orbit extractions; fewer when pages lack text). Check `/credits` before running all ten.

## Smoke test without keys

`npx tsx spike/recognition.ts --goal 1 --dry-run` runs the whole flow on canned example.com data with no network and writes to `spike/.cache/dry-run/results/`. `npx tsx spike/summarize.ts --dir spike/.cache/dry-run/results` summarises it.

## Notes

- LinkedIn: queries with `site:linkedin.com/in` go to Exa with `includeDomains: ["linkedin.com"]`, no contents, and only result titles are parsed. No linkedin.com page is ever requested (Jina is skipped for it too).
- Orbit people are kept only if their quote (at least 20 characters) is an exact substring of the page text after `norm()`. Failures are counted per goal.
- If fewer than 3 people score fit ≥ 0.5, the spike fills the top 3 with the best below-threshold people (flagged `belowThreshold`) so their orbits are still measured.
