#!/usr/bin/env bash
# v2 (StanLead): a throwaway copy of origin/main for the mock-mode proof inserts, at $APP
# (default /tmp/stanlead-video-app), served on $PORT (default 3317) with ALLOW_MOCK=1 and no keys.
# Nothing in the repo is edited; no real database is copied (data/ starts empty).
#
# Fixture COPIES only: the video-world brand renames (Glow Recipe → Dewline, Topicals → Fable Skin,
# Bubble Skincare → Lumen Skin, Dew Drops → Daily Dew Serum, stan.example → stan.store), plus
# hasAudio:true on the mock Path Card so its voice-note player renders (capture-v2.mjs serves a
# placeholder clip for it; the film's vouch voice is added in the edit).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
APP="${APP:-/tmp/stanlead-video-app}"
PORT="${PORT:-3317}"
REF="${REF:-origin/main}"

pkill -f "next start -p $PORT" 2>/dev/null || true
lsof -ti tcp:"$PORT" | xargs kill 2>/dev/null || true

# Keep node_modules between runs (install is --frozen-lockfile anyway).
mkdir -p "$APP"
find "$APP" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
git -C "$REPO" archive "$REF" | tar -x -C "$APP"
cd "$APP"
pnpm install --frozen-lockfile --prefer-offline >/dev/null

FX="eval/fixtures"
for f in "$FX/demo-phase1.jsonl" "$FX/demo-phase2.jsonl" "$FX/demo-card.json" "$FX/research/world.ts" \
         "$FX/pages/team-photos.html" "$FX/pages/synthetic-team.txt" "$FX/pages/synthetic-panel.txt" "$FX/pages/stan-store.html"; do
  [ -f "$f" ] || continue
  perl -pi -e 's/Glow Recipe/Dewline/g; s/glow recipe/dewline/g; s/glowrecipe\.example/dewline.example/g; s/glow-recipe/dewline/g;
               s/Topicals/Fable Skin/g; s/topicals\.example/fableskin.example/g; s#/topicals/i#/fable skin/i#g; s/topicals/fable-skin/g;
               s/Bubble Skincare/Lumen Skin/g; s/Dew Drops/Daily Dew Serum/g; s/dew-drops/daily-dew-serum/g; s/Faded serum/Clear serum/g; s/faded-creators/clear-creators/g;
               s#stan\.example/kaybeauty#stan.store/kaybeauty#g; s#linktr\.ee/kaybeauty#stan.store/kaybeauty#g' "$f"
done
perl -0pi -e 's/"hasAudio": false/"hasAudio": true/' "$FX/demo-card.json"
if grep -rqiE "glow ?recipe|glowrecipe|topicals|bubble skincare|dew drops|cloud drops|faded serum|linktr|stan\.example" "$FX"/demo-*; then
  echo "rename incomplete" >&2; exit 1
fi

cat > .env.local <<EOF
ALLOW_MOCK=1
MESSAGING=sim
PUBLIC_BASE_URL=https://stanlead.demo
DATA_DIR=./data
CACHE_PATH=./data/bridge.db
EOF
rm -rf data && mkdir -p data

NEXT_TELEMETRY_DISABLED=1 pnpm build >/dev/null
(PORT=$PORT NEXT_TELEMETRY_DISABLED=1 nohup pnpm exec next start -p "$PORT" > /tmp/stanlead-video-server.log 2>&1 &)
for i in $(seq 1 60); do curl -sf "http://localhost:$PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://localhost:$PORT/api/health" >/dev/null && echo "StanLead (video copy, mock) on http://localhost:$PORT"
