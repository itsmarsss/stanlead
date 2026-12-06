#!/usr/bin/env bash
# One command to run StanLead locally.
#   ./scripts/dev.sh           install if needed, start the dev server, open the test front end
#   ./scripts/dev.sh mock      same, but open a recorded run (no keys or credits)
#   ./scripts/dev.sh app       same, but open the real app instead of the lab
#   ./scripts/dev.sh doctor    preflight check (keys, models, search, database)
#   ./scripts/dev.sh test      typecheck + unit tests + offline eval
set -euo pipefail
cd "$(dirname "$0")/.."

mode="${1:-lab}"
port="${PORT:-3000}"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf '\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

# Node 22+ (better-sqlite3 needs it).
command -v node >/dev/null || die "Node is not installed. Install Node 22 or newer."
node_major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$node_major" -ge 22 ] || die "Node $node_major found; StanLead needs Node 22 or newer."

# pnpm, through corepack when possible.
if ! command -v pnpm >/dev/null || [ "$(pnpm --version | cut -d. -f1)" -lt 10 ]; then
  say "Setting up pnpm..."
  corepack enable 2>/dev/null || npm i -g pnpm@10 >/dev/null
fi

# Install when node_modules is missing, came from npm, or is older than the lockfile.
if [ ! -d node_modules/.pnpm ] || [ pnpm-lock.yaml -nt node_modules/.modules.yaml ]; then
  say "Installing dependencies..."
  rm -rf node_modules
  pnpm install --frozen-lockfile
fi

# Keys live in .env.local; never overwrite it.
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  say "Created .env.local from .env.example. Add your keys to it, then run this again."
  [ "$mode" = mock ] || exit 1
fi

# Local testing: dev pages on, no rate limit, links point at this port.
export ALLOW_MOCK=1
export RATE_LIMIT_PER_MIN=0
export PUBLIC_BASE_URL="${PUBLIC_BASE_URL_OVERRIDE:-http://localhost:$port}"

case "$mode" in
  doctor) exec pnpm run doctor ;;
  test)
    pnpm typecheck
    pnpm test
    exec pnpm eval --no-report ;;
  lab)  path="/dev/lab" ;;
  mock) path="/dev/lab?mock=1&go=1" ;;
  app)  path="/" ;;
  *) die "Unknown mode '$mode'. Use: lab, mock, app, doctor, test." ;;
esac

url="http://localhost:$port$path"
say "Starting StanLead on $url"
say "Also: /dev/phone (Text StanLead fake phone), / (real app). Ctrl+C to stop."

# Open the browser once the server answers.
(
  for _ in $(seq 60); do
    curl -sf "http://localhost:$port/api/health" >/dev/null 2>&1 && break
    sleep 1
  done
  command -v open >/dev/null && open "$url" || true
) &

exec pnpm dev --port "$port"
