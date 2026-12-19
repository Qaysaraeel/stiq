#!/usr/bin/env bash
# Soak test: runs Stiq for MINUTES with steady captures and logs memory every minute.
#
#   scripts/soak.sh 60
#
# - Uses a separate data profile (STIQ_PROFILE=soak): your real items are not touched.
# - Overwrites your clipboard every 2 seconds while it runs.
# - Writes stiq-soak-*.png into your screenshot folder every 20 seconds and deletes them at the end.
# Pass: total memory at the end is at most 30 MB above the value at minute 10.
set -euo pipefail

MINUTES=${1:?usage: scripts/soak.sh MINUTES}
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$APP_DIR/src-tauri/target/debug/bundle/macos/Stiq.app/Contents/MacOS/app"
DATA="$HOME/Library/Application Support/dev.stiq.app/profiles/soak"
SHOTS=$(defaults read com.apple.screencapture location 2>/dev/null || echo "$HOME/Desktop")
SHOTS=${SHOTS/#\~/$HOME}
CSV="$APP_DIR/soak-$(date +%Y%m%d-%H%M).csv"

[ -x "$BIN" ] || { echo "Build first: npx tauri build --debug --bundles app"; exit 1; }
if pgrep -f "Stiq.app/Contents/MacOS" >/dev/null; then
  echo "Stiq is running. Quit it from the menu bar first (only one Stiq can run)."; exit 1
fi
echo "Clipboard will be overwritten every 2 s for $MINUTES minutes. Ctrl-C to stop."

# Seed the profile: onboarding done, both sources on, login item left alone.
mkdir -p "$DATA"
sqlite3 "$DATA/stiq.db" "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT OR REPLACE INTO settings VALUES ('onboarded','1'),('capture_shots','1'),('capture_clip','1'),('paused','0');"

before=$(pgrep -f com.apple.WebKit.WebContent | sort || true)
STIQ_PROFILE=soak "$BIN" >/dev/null 2>&1 &
PID=$!
sleep 5
# shortcut: WebKit content processes started with Stiq are counted as Stiq's; another app opening a tab now would be counted too.
web=$(comm -13 <(echo "$before") <(pgrep -f com.apple.WebKit.WebContent | sort) | tr '\n' ' ')

cleanup() {
  kill "$PID" 2>/dev/null || true
  rm -f "$SHOTS"/stiq-soak-*.png
}
trap cleanup EXIT

rss() { ps -o rss= -p "$PID" $web 2>/dev/null | awk '{s+=$1} END {print int(s/1024)}'; }
echo "minute,rss_mb" > "$CSV"
n=0; base=""
for ((m = 1; m <= MINUTES; m++)); do
  for ((t = 0; t < 60; t += 2)); do
    echo "stiq soak $m-$t-$RANDOM" | pbcopy
    if ((t % 20 == 0)); then
      n=$((n + 1)); screencapture -x "$SHOTS/stiq-soak-$n.png"
      if ((n == 1)) && ! xattr -p com.apple.metadata:kMDItemIsScreenCapture "$SHOTS/stiq-soak-1.png" >/dev/null 2>&1; then
        echo "Note: screencapture files are not tagged as screenshots; only clipboard capture is exercised."
      fi
    fi
    sleep 2
  done
  mb=$(rss); echo "$m,$mb" >> "$CSV"; echo "minute $m: ${mb} MB"
  ((m == 10)) && base=$mb
done

end=$(rss)
echo "log: $CSV"
if [ -n "$base" ] && ((end > base + 30)); then
  echo "FAIL: ${end} MB at the end vs ${base} MB at minute 10"; exit 1
fi
echo "PASS: ${end} MB at the end${base:+ (minute 10: ${base} MB)}"
