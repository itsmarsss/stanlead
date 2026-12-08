#!/usr/bin/env bash
# Re-captures every Bridge UI shot for the launch video, from scratch:
#   bash video/capture/capture-all.sh            (all shots)
#   bash video/capture/capture-all.sh S12 S14    (some shots; the app copy is rebuilt either way)
# Needs: node 22, pnpm, ffmpeg. Builds/serves a throwaway copy of the app on :3317 (setup-app.sh),
# records into video/footage/ (capture.mjs), then stops that server. Never touches port 3000.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-3317}"
cd "$HERE"
[ -d node_modules/playwright ] || npm install --no-audit --no-fund
bash "$HERE/setup-app.sh"
trap 'pkill -f "next start -p $PORT" 2>/dev/null || true' EXIT
node "$HERE/capture.mjs" "$@"
