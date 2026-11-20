#!/usr/bin/env bash
# Build a debug APK and open its output folder in the file manager.
#
# Usage:
#   ./scripts/android-debug-apk.sh              # aarch64 (default)
#   ./scripts/android-debug-apk.sh --universal  # all ABIs
#   ./scripts/android-debug-apk.sh --no-open    # build only
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# shellcheck disable=SC1091
. "$ROOT/scripts/android-env.sh"

UNIVERSAL=0
OPEN=1
for arg in "$@"; do
  case "$arg" in
    --universal) UNIVERSAL=1 ;;
    --no-open) OPEN=0 ;;
    -h|--help)
      sed -n '2,8p' "$0"
      exit 0
      ;;
    *)
      printf 'Unknown arg: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

TARGET_ARGS=(--target aarch64)
if [[ "$UNIVERSAL" -eq 1 ]]; then
  TARGET_ARGS=()
fi

bash "$ROOT/scripts/sync-android-icons.sh"

printf 'Building debug APK…\n'
# ${arr[@]+…}: an empty array is "unbound" under set -u in bash 3.2 (macOS).
npm run tauri -- android build --debug --apk ${TARGET_ARGS[@]+"${TARGET_ARGS[@]}"}

APK_ROOT="src-tauri/gen/android/app/build/outputs/apk"
APK="$(find "$APK_ROOT" -type f -path '*/universal/debug/*.apk' 2>/dev/null | head -1 || true)"
if [[ -z "$APK" ]]; then
  APK="$(find "$APK_ROOT" -type f -name '*debug*.apk' 2>/dev/null | head -1 || true)"
fi
if [[ -z "$APK" ]]; then
  printf 'No debug APK found under %s\n' "$APK_ROOT" >&2
  exit 1
fi

OUT_DIR="$(dirname "$APK")"
printf 'APK: %s\n' "$APK"
printf 'Dir: %s\n' "$OUT_DIR"

if [[ "$OPEN" -eq 1 ]]; then
  if command -v open >/dev/null 2>&1; then
    open "$OUT_DIR"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$OUT_DIR"
  else
    printf 'No open/xdg-open; folder left at %s\n' "$OUT_DIR"
  fi
fi
