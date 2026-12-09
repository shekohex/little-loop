#!/usr/bin/env bash
# Builds a signed Android release of one flavor, as an APK, an AAB, or both.
#
#   scripts/build-android.sh <store|full> [apk|aab|both]
#
# The flavor is read twice, and must agree: by `app.config.js` (manifest, share
# intent, backup, billing) at prebuild, and by Metro (`metro.config.js`,
# `src/config/flavor.ts`) when the bundle is made. Both read
# EXPO_PUBLIC_LITTLELOOP_FLAVOR, which this script sets. Prebuild runs with
# --clean every time, so nothing generated for the other flavor is left behind.
#
# EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID, if set, is the Google client the app signs
# in with (src/config/google.ts).
#
# Signing uses ~/littleloop-keys/signing.properties (or $LITTLELOOP_SIGNING); the
# key and its passwords are read by Gradle and never printed. Needs JDK 17 and the
# Android SDK (JAVA_HOME, ANDROID_HOME).
#
# Output: apps/client/dist-android/<flavor>/littleloop-<flavor>-<versionName>-<versionCode>.{apk,aab}
set -euo pipefail

flavor="${1:-}"
kind="${2:-both}"
case "$flavor" in store | full) ;; *) echo "usage: $0 <store|full> [apk|aab|both]" >&2; exit 2 ;; esac
case "$kind" in apk | aab | both) ;; *) echo "usage: $0 <store|full> [apk|aab|both]" >&2; exit 2 ;; esac

cd "$(dirname "$0")/.."
export EXPO_PUBLIC_LITTLELOOP_FLAVOR="$flavor"
export EXPO_NO_TELEMETRY=1

signing="${LITTLELOOP_SIGNING:-$HOME/littleloop-keys/signing.properties}"
if [ ! -f "$signing" ]; then
  echo "No signing file at $signing: a release build would come out unsigned." >&2
  exit 1
fi

pnpm exec expo prebuild --platform android --clean --no-install

name="$(node -p "require('./app.json').expo.version")"
code="$(node -p "require('./app.json').expo.android.versionCode")"
out="dist-android/$flavor"
mkdir -p "$out"

tasks=()
[ "$kind" != "aab" ] && tasks+=(assembleRelease)
[ "$kind" != "apk" ] && tasks+=(bundleRelease)

(
  cd android
  ./gradlew "${tasks[@]}" \
    -x lintVitalAnalyzeRelease -x lintVitalReportRelease -x lintVitalRelease \
    ${LITTLELOOP_ABIS:+-PreactNativeArchitectures="$LITTLELOOP_ABIS"}
)

base="$out/littleloop-$flavor-$name-$code"
[ "$kind" != "aab" ] && cp android/app/build/outputs/apk/release/app-release.apk "$base.apk"
[ "$kind" != "apk" ] && cp android/app/build/outputs/bundle/release/app-release.aab "$base.aab"
ls -l "$out"
