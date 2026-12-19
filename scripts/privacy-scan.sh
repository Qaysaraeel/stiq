#!/usr/bin/env bash
# Refuses a tree that would leak private data into the public repository.
#   scripts/privacy-scan.sh DIR    -> prints each offending file; exit 1 if any
# Patterns are split ('/Use''rs') so this file does not match itself.
set -u
DIR=${1:?usage: privacy-scan.sh DIR}
# file:match lines minus known harmless matches, reduced to file names.
matches() { grep -rEIo "$1" "$DIR" | grep -vE "$2" | sed 's/:.*//'; }
hits=$(
  {
    matches '/Use''rs/[^/ ]+/' '/Use''rs/Shared/'
    matches '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' '@[0-9]+x\.(png|jpe?g|svg|tiff)$'
    grep -rEIl '[A-Za-z0-9-]+\.local\b' "$DIR"
    grep -rEIl 'BEGIN [A-Z ]*PRIV''ATE KEY' "$DIR"
    find "$DIR" -type f \( -name '*.p12' -o -name '*.key' -o -name '.env*' \)
  } 2>/dev/null | sort -u
)
if [ -n "$hits" ]; then
  echo "Data pribadi ditemukan di:"
  echo "$hits"
  exit 1
fi
