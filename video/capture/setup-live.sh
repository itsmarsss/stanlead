#!/usr/bin/env bash
# A second throwaway copy of the app for S16-live (capture-live.mjs): the repo's own .env.local
# (real keys; copied, never printed), ALLOW_MOCK=0, its own fresh data dir, port 3318.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
MAIN="$(cd "$REPO/../../.." && pwd)"          # the main checkout, which holds .env.local
APP="${LIVE_APP:-/tmp/bridge-video-live}"
PORT="${LIVE_PORT:-3318}"
pkill -f "next start -p $PORT" 2>/dev/null || true
rsync -a --delete --exclude node_modules --exclude .next --exclude video --exclude .git --exclude data --exclude '.env*' "$REPO/" "$APP/"
cp "$MAIN/.env.local" "$APP/.env.local"; chmod 600 "$APP/.env.local"
cd "$APP"
pnpm install --frozen-lockfile --prefer-offline >/dev/null
rm -rf data && mkdir -p data
NEXT_TELEMETRY_DISABLED=1 pnpm build >/dev/null
(ALLOW_MOCK=0 DATA_DIR=./data CACHE_PATH=./data/bridge.db PUBLIC_BASE_URL="http://localhost:$PORT" MESSAGING=sim \
  PORT=$PORT NEXT_TELEMETRY_DISABLED=1 nohup pnpm exec next start -p "$PORT" > /tmp/bridge-video-live.log 2>&1 &)
for i in $(seq 1 60); do curl -sf "http://localhost:$PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://localhost:$PORT/api/health" >/dev/null && echo "Bridge (live copy) on http://localhost:$PORT"
