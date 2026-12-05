# CLAUDE.md

@AGENTS.md

## Claude Code specifics

- Start from the GitHub issue: `gh issue view <n>`. Its "Spec" section names the exact doc sections to read. The docs are long (`dev/docs/05-pipeline.md` is ~700 lines), so read only those sections.
- When a task touches the contracts (`lib/types.ts`, `lib/events.ts`) or the schema (`lib/db.ts`), show the diff to the user before changing other code to match.
- Before calling something done, run `npm run typecheck && npm test` and the issue's "How to verify" steps, and say plainly if anything fails.
- Never run `npm run eval`, the spike, or many live runs without asking: each live run costs ~280k tokens of the team's OpenRouter credits.
- Commits: one line, `<type>: <msg>`, ~60 characters, **no Co-Authored-By or "Generated with" lines**. PR bodies start with `Closes #<n>`, also with no attribution lines.
