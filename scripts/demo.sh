#!/usr/bin/env bash
# Demo-day commands in one place. Works on a laptop and in the Railway shell (uses as-app there).
#   ./scripts/demo.sh pin [label]     run the demo profile live and pin it (default label: demo)
#   ./scripts/demo.sh warm            run phase 1 of the demo profile so the stage run is fast
#   ./scripts/demo.sh doctor          preflight; checks the pinned "demo" run too
#   ./scripts/demo.sh smoke [url]     health + mock stream against a deploy (default http://localhost:3000)
#   ./scripts/demo.sh show            print the pinned demo run id and its replay link
#
# The demo profile lives in scripts/demo.local.env (gitignored; GOAL, NAME, ABOUT, LINK, KNOW), or in
# DEMO_GOAL/DEMO_NAME/DEMO_ABOUT/DEMO_LINK/DEMO_KNOW on the host. Real people's details never live in the repo.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f scripts/demo.local.env ] && . scripts/demo.local.env
GOAL="${DEMO_GOAL:-${GOAL:-}}"; NAME="${DEMO_NAME:-${NAME:-}}"; ABOUT="${DEMO_ABOUT:-${ABOUT:-}}"
LINK="${DEMO_LINK:-${LINK:-}}"; KNOW="${DEMO_KNOW:-${KNOW:-}}"

mode="${1:-}"
# In the Railway image, as-app fixes volume ownership and drops to the app user.
run() { if command -v as-app >/dev/null; then as-app "$@"; else "$@"; fi; }
db="${CACHE_PATH:-./data/bridge.db}"
base="${PUBLIC_BASE_URL:-http://localhost:${PORT:-3000}}"

if [ "$mode" = pin ] || [ "$mode" = warm ]; then
  [ -n "$GOAL" ] && [ -n "$LINK" ] || { echo "No demo profile: copy it into scripts/demo.local.env (GOAL, NAME, ABOUT, LINK, KNOW) or set DEMO_*." >&2; exit 1; }
fi

case "$mode" in
  pin)
    label="${2:-demo}"
    run pnpm cli --live --pin "$label" --goal "$GOAL" --name "$NAME" --about "$ABOUT" --link "$LINK" --know "$KNOW"
    echo "Pinned as '$label'. Replay: $base/?demo=$label" ;;
  warm)
    run pnpm warm --goal "$GOAL" --name "$NAME" --about "$ABOUT" --link "$LINK" ;;
  doctor)
    run pnpm run doctor --label demo ;;
  smoke)
    run pnpm smoke "${2:-$base}" ;;
  show)
    command -v sqlite3 >/dev/null || { echo "sqlite3 not installed; open $base/?demo=demo instead"; exit 0; }
    sqlite3 "$db" "select id, pinned_label, goal from runs where pinned_label is not null" | while IFS='|' read -r id label goal; do
      echo "$label: $id ($goal)"; echo "  replay: $base/?demo=$label"; echo "  lab:    $base/dev/lab?run=$id&go=1"
    done ;;
  *)
    sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
