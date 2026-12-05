# dev/

Everything the team (and coding agents) need to build **Bridge** for HackAI 3.0. The app code will live at the repo root; this folder holds the plan, the spec, and the working logs.

| File | What it's for | Update it when |
|---|---|---|
| [AGENTS.md](AGENTS.md) | Instructions for any coding agent (Claude Code, Cursor, Codex…): rules, conventions, where things are | A convention changes |
| [CLAUDE.md](CLAUDE.md) | Claude Code entry point; imports AGENTS.md | Rarely |
| [BACKLOG.md](BACKLOG.md) | Every task, broken down, with owner and status | You start or finish a task |
| [DEVLOG.md](DEVLOG.md) | Time-stamped log of what happened, what broke, what we learned | Every couple of hours, and after anything notable |
| [DECISIONS.md](DECISIONS.md) | Design decisions after D13 | Whenever the team changes the spec |
| [SETUP.md](SETUP.md) | Getting a dev machine running, keys, commands | Setup changes |
| [env.example](env.example) | Every environment variable, copy to `.env.local` at the repo root | A variable is added |
| [docs/](docs/README.md) | The full plan and technical spec (7 files + diagrams) | The spec changes (log it in DECISIONS.md too) |
| [hack-detail.md](hack-detail.md) | The challenge, judging, prizes, sponsor, logistics | — |
| [tim-hackai-plan.md](tim-hackai-plan.md) | Tim's merged plan (Keystone) | — |
| [plan-compare.html](plan-compare.html) | Bridge vs Keystone: diff, scorecard, what to take, go-wild ideas | Open in a browser |

## Start here

1. Read [docs/README.md](docs/README.md) (5 minutes), then [docs/01-plan.md](docs/01-plan.md).
2. Read the spec file for your track:
   - Pipeline lead → [docs/05-pipeline.md](docs/05-pipeline.md)
   - Frontend lead → [docs/06-frontend.md](docs/06-frontend.md) and [docs/04-api-and-events.md](docs/04-api-and-events.md)
   - Prompts and infra → [docs/03-architecture.md](docs/03-architecture.md), [docs/04-api-and-events.md](docs/04-api-and-events.md), [docs/07-cache-ops-testing.md](docs/07-cache-ops-testing.md)
   - Story and demo → [docs/02-demo-and-story.md](docs/02-demo-and-story.md)
3. Follow [SETUP.md](SETUP.md).
4. Pick up a task in [BACKLOG.md](BACKLOG.md), put your name on it, and go.

## Key times

| When | What |
|---|---|
| Sun 2 AM | Integration checkpoint: demo goal works end to end once |
| Sun 4 AM | Demo path found, or switch to the backup goal |
| **Sun 10 AM** | **Feature freeze** |
| Sun 3:30 PM | Final Build in Public post |
| **Sun 4 PM** | **Submit** |
| Sun 4:30 PM | Judging |
