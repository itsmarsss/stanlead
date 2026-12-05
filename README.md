# Bridge

Bridge (HackAI 3.0) takes a goal, finds the person who can say yes, shows the people around them (every link backed by a quote-checked public source), lets you tap the ones you know, then writes the path, things to talk about and the messages, and makes a Path Card a friend can vouch on by voice. It is a Next.js app at the repo root; `npm i && npm run dev`, then open `/?mock=1` to run against the recorded streams with no keys (`ALLOW_MOCK=1`).

Start at [`dev/README.md`](dev/README.md).

## Deploy (Railway)

The repo carries the deploy config: `Dockerfile` (Node 22, builds better-sqlite3), `railway.json` (Dockerfile build, `npm start`, health check `/api/health`, 1 replica, no sleeping) and `.dockerignore`. A person with the team's Railway account then:

1. Creates a project from this GitHub repo, branch `main`, deploy on push.
2. Adds a volume mounted at `/data`.
3. Sets the variables from `dev/env.example`, plus `DATA_DIR=/data`, `CACHE_PATH=/data/bridge.db` and `PUBLIC_BASE_URL=https://<app>.up.railway.app`.
4. Generates a domain, keeps exactly one instance, and checks `https://<app>.up.railway.app/api/health` → `{"ok":true,"db":true,…}`.

Full steps, checks and gotchas: [`dev/SETUP.md` § Hosting](dev/SETUP.md#hosting-railway).
