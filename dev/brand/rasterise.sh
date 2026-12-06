#!/usr/bin/env bash
# Rasterise one StanLead direction to the extension's PNG icons (16, 32, 48, 128) with tools
# already on a Mac: headless Google Chrome draws the SVG on a transparent page sized exactly to
# the icon and screenshots it. No new dependencies.
#
#   dev/brand/rasterise.sh                       # direction a-warm-s, writes to dev/brand/out/
#   dev/brand/rasterise.sh a-warm-s extension/static
#
# 16 and 32 use mark-16.svg (the simplified drawing; 32 is the toolbar icon on a 2x screen),
# 48 and 128 use mark.svg.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dir="${1:-a-warm-s}"
out="${2:-$here/out}"
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[ -x "$chrome" ] || { echo "Google Chrome not found; set CHROME=/path/to/chrome" >&2; exit 1; }
[ -d "$here/$dir" ] || { echo "no such direction: $dir" >&2; exit 1; }
mkdir -p "$out"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for size in 16 32 48 128; do
  src="$here/$dir/mark.svg"; [ "$size" -le 32 ] && src="$here/$dir/mark-16.svg"
  svg="$(sed -E "s/ width=\"[0-9]+\" height=\"[0-9]+\"/ width=\"$size\" height=\"$size\"/" "$src")"
  printf '<!doctype html><html><body style="margin:0;background:transparent"><div style="line-height:0">%s</div></body></html>' "$svg" > "$tmp/p.html"
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --default-background-color=00000000 --force-device-scale-factor=1 --window-size="$size,$size" \
    --screenshot="$out/icon-$size.png" "file://$tmp/p.html" >/dev/null 2>&1
  echo "wrote $out/icon-$size.png"
done
