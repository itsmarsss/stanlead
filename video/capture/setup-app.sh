#!/usr/bin/env bash
# Builds a throwaway copy of Bridge for the video at $APP (default /tmp/bridge-video-app) and
# starts it on port $PORT (default 3317). Nothing in the repo is edited.
#
# 1. rsync the repo (no node_modules/.next/data/video) and install deps offline.
# 2. Swap the real brand names in the fixture COPIES only (video world, see video/script.md § Names):
#    Glow Recipe → Dewline, Topicals → Fable Skin, Bubble Skincare → Lumen Skin, and their domains/ids.
# 3. Record the synthetic run (scripts/record-demo.ts + the Generic style; see record-synthetic.ts)
#    into a fresh $APP/data/bridge.db, pinned as "demo".
# 4. next build + next start with ALLOW_MOCK=1 MESSAGING=sim and no API keys.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
APP="${APP:-/tmp/bridge-video-app}"
PORT="${PORT:-3317}"

pkill -f "next start -p $PORT" 2>/dev/null || true
lsof -ti tcp:"$PORT" | xargs kill 2>/dev/null || true

rsync -a --delete --exclude node_modules --exclude .next --exclude video --exclude .git --exclude data --exclude '.env*' "$REPO/" "$APP/"
cd "$APP"
pnpm install --frozen-lockfile --prefer-offline >/dev/null

FX="eval/fixtures"
for f in "$FX/demo-phase1.jsonl" "$FX/demo-phase2.jsonl" "$FX/demo-card.json" "$FX/research/world.ts" \
         "$FX/pages/team-photos.html" "$FX/pages/synthetic-team.txt" "$FX/pages/synthetic-panel.txt" "$FX/pages/stan-store.html"; do
  perl -pi -e 's/Glow Recipe/Dewline/g; s/glow recipe/dewline/g; s/glowrecipe\.example/dewline.example/g; s/glow-recipe/dewline/g;
               s/Topicals/Fable Skin/g; s/topicals\.example/fableskin.example/g; s#/topicals/i#/fable skin/i#g; s/topicals/fable-skin/g;
               s/Bubble Skincare/Lumen Skin/g; s/Dew Drops/Daily Dew Serum/g; s/dew-drops/daily-dew-serum/g; s/Faded serum/Clear serum/g; s/faded-creators/clear-creators/g;
               s#stan\.example/kaybeauty#stan.store/kaybeauty#g' "$f"
done
# Kay's one link is her Stan Store, everywhere (no link-in-bio competitor in a Stan video). In the
# synthetic world: her profile link becomes the Stan Store page the world already has; the old
# Linktree page moves to her own (fictional) site and is no longer linked; and her writing sample is
# the bio line that is on that Stan page, so "Your voice" is learned from the Stan bio.
W="$FX/research/world.ts"
perl -pi -e 's#links: \["https://linktr\.ee/kaybeauty"\]#links: ["https://stan.store/kaybeauty"]#;
             s#linktree: "https://linktr\.ee/kaybeauty"#site: "https://kaybrooks.example"#; s#URL\.linktree#URL.site#g;
             s#"Kay Brooks \| Linktree"#"Kay Brooks"#; s#behind her Linktree#on her Stan Store#;
             s#^export const SAMPLE_REAL = .*#export const SAMPLE_REAL = "Honest skincare for oily and acne-prone skin, filmed in a tiny Toronto bathroom.";#' "$W"
if grep -rqiE "glow ?recipe|glowrecipe|topicals|bubble skincare|dew drops|cloud drops|faded serum|linktr|stan\.example" "$FX"/demo-* "$W"; then
  echo "rename incomplete" >&2; exit 1
fi

cat > .env.local <<EOF
ALLOW_MOCK=1
MESSAGING=sim
PUBLIC_BASE_URL=${PUBLIC_BASE_URL:-https://bridge.demo}
DATA_DIR=./data
CACHE_PATH=./data/bridge.db
EOF

rm -rf data && mkdir -p data
cp "$HERE/record-synthetic.ts" scripts/record-synthetic.ts
pnpm exec tsx scripts/record-synthetic.ts ./data/bridge.db | tail -1 > data/synthetic-run-id
echo "synthetic run: $(cat data/synthetic-run-id)"

NEXT_TELEMETRY_DISABLED=1 pnpm build >/dev/null
(PORT=$PORT NEXT_TELEMETRY_DISABLED=1 nohup pnpm exec next start -p "$PORT" > /tmp/bridge-video-server.log 2>&1 &)
for i in $(seq 1 60); do curl -sf "http://localhost:$PORT/api/health" >/dev/null && break; sleep 0.5; done
curl -sf "http://localhost:$PORT/api/health" >/dev/null && echo "Bridge (video copy) on http://localhost:$PORT"
