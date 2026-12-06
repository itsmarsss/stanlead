# dev/

Everything the team (and coding agents) need to build **StanLead** for HackAI 3.0. The app code lives at the repo root; this folder holds the plan, the spec and the working logs. **The work itself is tracked in [GitHub issues](https://github.com/itsmarsss/hackaistan3.0/issues)**; start with the pinned tracker.

| File | What it's for | Update it when |
|---|---|---|
| [AGENTS.md](AGENTS.md) | Rules, conventions and workflow for any coding agent (Claude Code, Cursor, Codex…) | A convention changes |
| [CLAUDE.md](CLAUDE.md) | Claude Code entry point; imports AGENTS.md | Rarely |
| [BACKLOG.md](BACKLOG.md) | Map of the GitHub issues (number, track, priority, milestone, dependencies) | Issues are added |
| [DEVLOG.md](DEVLOG.md) | Time-stamped log of what happened, what broke, what we measured | Every couple of hours, and after anything notable |
| [DECISIONS.md](DECISIONS.md) | Decisions D14+ (the v3 recognition flow and later) | Whenever the team changes the spec |
| [SETUP.md](SETUP.md) | Dev machine setup, keys, commands, hosting, the database | Setup changes |
| [env.example](env.example) | Every environment variable; copy to `.env.local` at the repo root | A variable is added |
| [docs/](docs/README.md) | The spec, v3 (7 files) | The spec changes (log it in DECISIONS.md too) |
| [hack-detail.md](hack-detail.md) | The challenge, judging, prizes, sponsor, logistics | — |
| [tim-hackai-plan.md](tim-hackai-plan.md) | Tim's merged plan (Keystone); its Path Card and vouch are in v3 | — |
| [hackai-build-plan.docx](hackai-build-plan.docx) | The original v2 build plan export | — |
| [plan-compare.html](plan-compare.html) | The first comparison of StanLead and Keystone (superseded by v3) | — |

## Start here

1. Read [docs/README.md](docs/README.md) (5 minutes), then [docs/01-plan.md](docs/01-plan.md).
2. Read the spec file for your track:
   - Pipeline lead → [docs/05-pipeline.md](docs/05-pipeline.md)
   - Frontend lead → [docs/06-frontend.md](docs/06-frontend.md) and [docs/04-api-and-events.md](docs/04-api-and-events.md)
   - Prompts and infra → [docs/03-architecture.md](docs/03-architecture.md), [docs/04-api-and-events.md](docs/04-api-and-events.md), [docs/07-cache-ops-testing.md](docs/07-cache-ops-testing.md)
   - Story and demo → [docs/02-demo-and-story.md](docs/02-demo-and-story.md)
3. Follow [SETUP.md](SETUP.md).
4. Take an issue: `gh issue list --label agent-ready --label P0`, assign yourself, branch, and go.

## Key times

| When | What |
|---|---|
| Sat 1 PM | Spike go/no-go (#2) |
| Sat 3 PM | M1 · Foundations + spike |
| Sat ~11 PM | Real Path Card sent to the real bridge (#24) |
| Sun 2 AM | M2 · End-to-end |
| **Sun 10 AM** | **M3 · Feature freeze** |
| Sun 3:30 PM | Final Build in Public post |
| **Sun 4 PM** | **M4 · Submit** |
| Sun 4:30 PM | Judging |
