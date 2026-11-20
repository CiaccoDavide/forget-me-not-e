#!/usr/bin/env bash
# Phone layout audit (#206): pass/fail report + screenshots per section.
#
# Boots an emulator read-only (nothing it does is saved) unless a device is
# already connected, builds and installs the debug APK, clears the app's
# data, sizes the screen to a 360 px-wide phone, and runs
# scripts/android-ui-audit.mjs over the WebView's DevTools socket.
#
# Usage:
#   ./scripts/android-ui-audit.sh                  # build, boot first AVD, audit
#   ./scripts/android-ui-audit.sh --no-build       # reuse the last debug APK
#   ./scripts/android-ui-audit.sh --avd NAME       # pick the emulator image
#   ./scripts/android-ui-audit.sh --serial ID      # use a connected device (its app data is cleared!)
#   ./scripts/android-ui-audit.sh --width 412      # CSS width to test (default 360)
#   ./scripts/android-ui-audit.sh --out DIR        # report folder (default: a temp dir)
#   ./scripts/android-ui-audit.sh --keep           # leave the emulator running
#
# Exit code: 0 pass, 1 layout failures, 2 setup/run error.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
. "$ROOT/scripts/android-env.sh"

APP_ID="com.davidecondense.forgetmenote"
ADB="$ANDROID_HOME/platform-tools/adb"
EMULATOR="$ANDROID_HOME/emulator/emulator"
PORT=9222

BUILD=1 AVD="" SERIAL="" WIDTH=360 OUT="" KEEP=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-build) BUILD=0 ;;
    --avd) AVD="$2"; shift ;;
    --serial) SERIAL="$2"; shift ;;
    --width) WIDTH="$2"; shift ;;
    --out) OUT="$2"; shift ;;
    --keep) KEEP=1 ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) printf 'Unknown arg: %s\n' "$1" >&2; exit 2 ;;
  esac
  shift
done
OUT="${OUT:-${TMPDIR:-/tmp}/fmn-ui-audit-$(date +%Y%m%d-%H%M%S)}"

STARTED_EMU=0
adbs() { "$ADB" -s "$SERIAL" "$@"; }

cleanup() {
  if [[ -n "$SERIAL" ]]; then
    adbs shell wm size reset >/dev/null 2>&1 || true
    adbs forward --remove "tcp:$PORT" >/dev/null 2>&1 || true
    if [[ $STARTED_EMU == 1 && $KEEP == 0 ]]; then
      adbs emu kill >/dev/null 2>&1 || true
    fi
  fi
}
trap cleanup EXIT

# 1. Device: given, an emulator already running, or boot one read-only.
if [[ -z "$SERIAL" ]]; then
  SERIAL="$("$ADB" devices | awk '/^emulator-[0-9]+\tdevice$/ {print $1; exit}')"
fi
if [[ -z "$SERIAL" ]]; then
  AVD="${AVD:-$("$EMULATOR" -list-avds | head -1)}"
  [[ -n "$AVD" ]] || { echo "No AVD found; create one in Android Studio or pass --serial." >&2; exit 2; }
  echo "Booting $AVD (read-only)…"
  "$EMULATOR" -avd "$AVD" -read-only -no-window -no-audio -no-snapshot-save -no-boot-anim \
    >"${TMPDIR:-/tmp}/fmn-ui-audit-emulator.log" 2>&1 &
  STARTED_EMU=1
  for _ in $(seq 1 60); do
    SERIAL="$("$ADB" devices | awk '/^emulator-[0-9]+\tdevice$/ {print $1; exit}')"
    [[ -n "$SERIAL" ]] && break
    sleep 2
  done
  [[ -n "$SERIAL" ]] || { echo "Emulator didn't come up." >&2; exit 2; }
fi
adbs wait-for-device
until [[ "$(adbs shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; do sleep 2; done
echo "Device: $SERIAL"

# 2. Build and install.
if [[ $BUILD == 1 ]]; then
  echo "Building the debug APK…"
  BUILD_LOG="${TMPDIR:-/tmp}/fmn-ui-audit-build.log"
  if ! bash "$ROOT/scripts/android-debug-apk.sh" --no-open >"$BUILD_LOG" 2>&1; then
    tail -30 "$BUILD_LOG" >&2
    echo "Build failed (full log: $BUILD_LOG)." >&2
    exit 2
  fi
fi
APK="$(ls -t "$ROOT"/src-tauri/gen/android/app/build/outputs/apk/*/debug/*.apk 2>/dev/null | head -1)"
[[ -n "$APK" ]] || { echo "No debug APK; run without --no-build." >&2; exit 2; }
adbs install -r "$APK" >/dev/null
adbs shell pm clear "$APP_ID" >/dev/null

# 3. A phone-width screen: CSS px × density.
DENSITY="$(adbs shell wm density | tr -d '\r' | awk '{print $NF}' | tail -1)"
PX_W=$(( WIDTH * DENSITY / 160 ))
PX_H=$(( PX_W * 16 / 9 ))
adbs shell wm size "${PX_W}x${PX_H}"

# 4. Launch and attach to the WebView.
adbs shell input keyevent KEYCODE_WAKEUP
adbs shell wm dismiss-keyguard >/dev/null 2>&1 || true
adbs shell am start -W -n "$APP_ID/.MainActivity" >/dev/null
PID=""
for _ in $(seq 1 30); do
  PID="$(adbs shell pidof "$APP_ID" | tr -d '\r')"
  [[ -n "$PID" ]] && adbs shell cat /proc/net/unix | grep -q "webview_devtools_remote_$PID" && break
  sleep 1
done
[[ -n "$PID" ]] || { echo "The app didn't start." >&2; exit 2; }
adbs forward "tcp:$PORT" "localabstract:webview_devtools_remote_$PID" >/dev/null
sleep 3

# 5. Audit.
echo "Auditing at ${WIDTH} px → $OUT"
set +e
node "$ROOT/scripts/android-ui-audit.mjs" --port "$PORT" --out "$OUT"
STATUS=$?
set -e
exit $STATUS
