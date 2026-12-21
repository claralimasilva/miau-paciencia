#!/usr/bin/env bash
set -euo pipefail
umask 077

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$(realpath -m "${1:-$root/dist}")"
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${sdk:?Android SDK directory missing}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
test -f "$platform"
for tool in aapt2 aapt d8 zipalign apksigner; do test -x "$tools/$tool"; done
: "${MIAU_PACIENCIA_KEYSTORE_FILE:?Signing keystore path required}"
: "${MIAU_PACIENCIA_STORE_PASSWORD:?Keystore password required}"
: "${MIAU_PACIENCIA_KEY_ALIAS:?Key alias required}"
: "${MIAU_PACIENCIA_CERT_SHA256:?Signing certificate SHA-256 required}"
export MIAU_PACIENCIA_STORE_PASSWORD
expected="${MIAU_PACIENCIA_CERT_SHA256//:/}"
expected="${expected,,}"
[[ "$expected" =~ ^[0-9a-f]{64}$ ]]
actual="$(keytool -exportcert -storetype PKCS12 -keystore "$MIAU_PACIENCIA_KEYSTORE_FILE" \
  -storepass:env MIAU_PACIENCIA_STORE_PASSWORD -alias "$MIAU_PACIENCIA_KEY_ALIAS" |
  sha256sum | cut -d ' ' -f1)"
[[ "$actual" == "$expected" ]] || { echo 'Wrong signing certificate.' >&2; exit 1; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$tmp/dex"
"$tools/aapt2" compile --dir "$root/src/res" -o "$tmp/resources.zip"
"$tools/aapt2" link -I "$platform" --manifest "$root/src/AndroidManifest.xml" \
  -0 wav -A "$root/src/assets" -o "$tmp/unsigned.apk" "$tmp/resources.zip"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$platform" \
  -d "$tmp/classes" "$root/src/java/MainActivity.java"
jar cf "$tmp/classes.jar" -C "$tmp/classes" .
"$tools/d8" --release --min-api 26 --lib "$platform" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex" && zip -q -0 "$tmp/unsigned.apk" classes.dex)
"$tools/zipalign" -f 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
"$tools/apksigner" sign --ks "$MIAU_PACIENCIA_KEYSTORE_FILE" --ks-type PKCS12 \
  --ks-key-alias "$MIAU_PACIENCIA_KEY_ALIAS" \
  --ks-pass env:MIAU_PACIENCIA_STORE_PASSWORD --key-pass env:MIAU_PACIENCIA_STORE_PASSWORD \
  --v4-signing-enabled false --out "$tmp/miau-paciencia.apk" "$tmp/aligned.apk"
"$tools/apksigner" verify --min-sdk-version 26 --verbose --print-certs "$tmp/miau-paciencia.apk" > "$tmp/certs"
grep -Fxq 'Verified using v2 scheme (APK Signature Scheme v2): true' "$tmp/certs"
mapfile -t signers < <(sed -nE 's/^(Signer #[0-9]+|V[1-4](\.[0-9]+)? Signer( #[0-9]+)?:?) certificate SHA-256 digest: ([0-9a-fA-F]{64})$/\4/p' "$tmp/certs")
[[ "$(grep -v '^Source Stamp Signer certificate SHA-256 digest:' "$tmp/certs" |
  grep -c 'certificate SHA-256 digest:' || true)" == 1 ]]
[[ ${#signers[@]} -eq 1 && "${signers[0],,}" == "$expected" ]]
"$tools/zipalign" -c 4 "$tmp/miau-paciencia.apk"
"$tools/aapt" dump badging "$tmp/miau-paciencia.apk" > "$tmp/badging"
grep -Eq "^package: name='app\.clarals\.miaupaciencia' versionCode='[0-9]+' versionName='[^']+'" "$tmp/badging"
grep -Fxq "sdkVersion:'26'" "$tmp/badging"
grep -Fxq "application-label:'Miau Paciência'" "$tmp/badging"
grep -Eq "^launchable-activity: name='app\.clarals\.miaupaciencia\.MainActivity' " "$tmp/badging"
mkdir -p "$out"
cp "$tmp/miau-paciencia.apk" "$out/"
(cd "$out" && sha256sum miau-paciencia.apk > miau-paciencia.apk.sha256)
