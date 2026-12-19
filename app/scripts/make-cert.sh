#!/usr/bin/env bash
# Creates the fixed self-signed code signing identity "Stiq Self-Signed" (run once, ever).
#
#   scripts/make-cert.sh
#
# Every release must be signed with the same identity: macOS then treats a new version as the
# same app and keeps the permissions the user granted (e.g. the Desktop folder).
# Output, outside the repository:
#   ~/.stiq-release/stiq-cert.p12          certificate + private key (back it up)
#   ~/.stiq-release/stiq-cert.p12.base64   the same, for the APPLE_CERTIFICATE GitHub secret
#   ~/.stiq-release/p12-password.txt       its password, for APPLE_CERTIFICATE_PASSWORD
# The identity is also imported into the login keychain for local release builds.
set -euo pipefail

NAME="Stiq Self-Signed"
DIR="$HOME/.stiq-release"
P12="$DIR/stiq-cert.p12"
# macOS's own LibreSSL writes a .p12 that `security import` accepts on every macOS version.
OPENSSL=/usr/bin/openssl

if [ -e "$P12" ]; then
  echo "Sertifikat sudah ada; memakai ulang yang lama menjaga identitas app: $P12"
  exit 1
fi

mkdir -p "$DIR"
chmod 700 "$DIR"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cat > "$TMP/cert.cnf" <<CNF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $NAME
[ext]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
CNF

"$OPENSSL" req -x509 -newkey rsa:2048 -nodes -days 3650 -config "$TMP/cert.cnf" \
  -keyout "$TMP/key.pem" -out "$TMP/cert.pem" 2>/dev/null
PASS=$("$OPENSSL" rand -hex 16)
"$OPENSSL" pkcs12 -export -name "$NAME" -inkey "$TMP/key.pem" -in "$TMP/cert.pem" \
  -out "$P12" -passout "pass:$PASS"
printf '%s' "$PASS" > "$DIR/p12-password.txt"
base64 -i "$P12" > "$P12.base64"
chmod 600 "$P12" "$P12.base64" "$DIR/p12-password.txt"

security import "$P12" -k "$HOME/Library/Keychains/login.keychain-db" -P "$PASS" -T /usr/bin/codesign >/dev/null
echo "Selesai. Identitas \"$NAME\" ada di keychain login."
echo "Simpan cadangan folder $DIR di tempat aman: tanpa sertifikat ini, update berikutnya akan meminta izin ulang."
