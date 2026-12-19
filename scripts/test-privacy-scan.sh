#!/usr/bin/env bash
# privacy_scan_blocks_private_data: privacy-scan.sh passes a clean tree and names every kind of private data.
set -u
SCAN="$(cd "$(dirname "$0")" && pwd)/privacy-scan.sh"
DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT
fail=0
# Split literals keep this file itself clean for the scan.
U=Users

# Retina image names and the shared folder are not private.
printf '%s\n' 'icons/tray@2x.png' "/$U/Shared/Applications" > "$DIR/clean.txt"
if ! bash "$SCAN" "$DIR" >/dev/null 2>&1; then echo "FAIL: clean tree rejected"; fail=1; fi

check() { # name, file, content
  printf '%s\n' "$3" > "$DIR/$2"
  out=$(bash "$SCAN" "$DIR" 2>&1); rc=$?
  if [ $rc -ne 1 ] || ! grep -q "$2" <<<"$out"; then echo "FAIL: $1 not blocked (rc=$rc)"; fail=1; fi
  rm -f "$DIR/$2"
}
check "home path"   home.txt   "see /$U/someone/Desktop"
check "email"       mail.txt   "contact x@""gmail.com"
check "hostname"    host.txt   "author macbook@host"".local"
check "private key" key.txt    "-----BEGIN PRIV""ATE KEY-----"
check "p12 file"    cert.p12   "binary"

[ $fail -eq 0 ] && echo "PASS privacy_scan_blocks_private_data"
exit $fail
