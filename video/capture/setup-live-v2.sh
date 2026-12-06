#!/usr/bin/env bash
# v2 (StanLead): a second throwaway copy of origin/main for P6-live (capture-live-v2.mjs): the main
# checkout's .env.local (real keys; copied, never printed), ALLOW_MOCK=0, a fresh empty data dir,
# port 3318.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
MAIN="${MAIN:-/Users/itsmarsss/Documents/stanhacks}"   # the main checkout, which holds .env.local
APP="${LIVE_APP:-/tmp/stanlead-video-live}"
PORT="${LIVE_PORT:-3318}"
REF="${REF:-origin/main}"
pkill -f "next start -p $PORT" 2>/dev/null || true
mkdir -p "$APP"
find "$APP" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
git -C "$REPO" archive "$REF" | tar -x -C "$APP"
cp "$MAIN/.env.local" "$APP/.env.local"; chmod 600 "$APP/.env.local"
cd "$APP"
pnpm install --frozen-lockfile --prefer-offline >/dev/null
rm -rf data && mkdir -p data
NEXT_TELEMETRY_DISABLED=1 pnpm build >/dev/null
(ALLOW_MOCK=0 DATA_DIR=./data CACHE_PATH=./data/bridge.db PUBLIC_BASE_URL="http://localhost:$PORT" MESSAGING=sim \
  PORT=$PORT NEXT_TELEMETRY_DISABLED=1 nohup pnpm exec next start -p "$PORT" > /tmp/stanlead-video-live.log 2>&1 &)
for i in $(seq 1 60); do curl -sf "http://localhost:$PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://localhost:$PORT/api/health" >/dev/null && echo "StanLead (live copy) on http://localhost:$PORT"
