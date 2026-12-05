# CLAUDE.md

@AGENTS.md

## Claude Code specifics

- The spec files are long. Read only the section you need (`dev/docs/05-pipeline.md` is ~850 lines); use the anchors in the "Where to find things" table above.
- When a task touches the contracts (`lib/types.ts`, `lib/events.ts`), show the diff to the user before changing the frontend or pipeline to match.
- Before calling something done, run `npm run typecheck && npm test`, and say plainly if anything fails.
- Never run `npm run eval` in a loop or on many goals without asking: each live run costs about 340k tokens of the team's OpenRouter credits.
- Update `dev/BACKLOG.md` and, when relevant, `dev/DEVLOG.md` as part of finishing a task, not as a separate step later.
