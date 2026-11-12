#!/usr/bin/env bash
# Android release build (#150): tauri android build → collect APK/AAB → sha256.
# Signs via Gradle when ANDROID_KEYSTORE_* env is set; otherwise prints a clear notice.
#
# Usage:
#   ./scripts/release-android.sh              # aarch64 APK + AAB → dist/android/
#   ./scripts/release-android.sh --universal  # all ABIs (larger)
#   ./scripts/release-android.sh --apk-only
#   ./scripts/release-android.sh --dry-run    # print version / plan only
#
# Signing (optional — never commit the keystore):
#   ANDROID_KEYSTORE_PATH=/path/to/upload.jks
#   ANDROID_KEYSTORE_PASSWORD=…
#   ANDROID_KEY_ALIAS=…
#   ANDROID_KEY_PASSWORD=…          # defaults to ANDROID_KEYSTORE_PASSWORD
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

UNIVERSAL=0
APK=1
AAB=1
DRY=0
for arg in "$@"; do
  case "$arg" in
    --universal) UNIVERSAL=1 ;;
    --apk-only) AAB=0 ;;
    --aab-only) APK=0 ;;
    --dry-run) DRY=1 ;;
    -h|--help)
      sed -n '2,18p' "$0"
      exit 0
      ;;
    *)
      printf 'Unknown arg: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

# NDK + ranlib wrappers needed for vendored OpenSSL on Android (skip for dry-run).
if [[ "$DRY" -eq 0 ]]; then
  # shellcheck disable=SC1091
  . "$ROOT/scripts/android-env.sh"
fi

VERSION="$(node -p "JSON.parse(require('fs').readFileSync('package.json','utf8')).version")"
VERSION_CODE="$(node scripts/android-version-code.mjs)"
APP_ID="com.davidecondense.forgetmenote"
OUT_DIR="dist/android"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

printf 'Forget me not(e) Android release\n'
printf '  applicationId  %s\n' "$APP_ID"
printf '  versionName    %s\n' "$VERSION"
printf '  versionCode    %s\n' "$VERSION_CODE"

SIGNING=0
if [[ -n "${ANDROID_KEYSTORE_PATH:-}" ]]; then
  if [[ ! -f "$ANDROID_KEYSTORE_PATH" ]]; then
    printf 'ANDROID_KEYSTORE_PATH is set but file missing: %s\n' "$ANDROID_KEYSTORE_PATH" >&2
    exit 1
  fi
  : "${ANDROID_KEYSTORE_PASSWORD:?ANDROID_KEYSTORE_PASSWORD required when keystore path is set}"
  : "${ANDROID_KEY_ALIAS:?ANDROID_KEY_ALIAS required when keystore path is set}"
  export ANDROID_KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}"
  SIGNING=1
  printf '  signing        yes (Gradle release signingConfig from env)\n'
else
  printf '  signing        no — set ANDROID_KEYSTORE_* to produce a signed release\n'
fi

TARGETS=(aarch64)
if [[ "$UNIVERSAL" -eq 1 ]]; then
  TARGETS=(aarch64 armv7 i686 x86_64)
fi
printf '  targets        %s\n' "${TARGETS[*]}"

if [[ "$DRY" -eq 1 ]]; then
  printf 'dry-run: stop before build\n'
  exit 0
fi

# Ensure env vars are visible to Gradle (build.gradle.kts reads them).
export ANDROID_KEYSTORE_PATH="${ANDROID_KEYSTORE_PATH:-}"
export ANDROID_KEYSTORE_PASSWORD="${ANDROID_KEYSTORE_PASSWORD:-}"
export ANDROID_KEY_ALIAS="${ANDROID_KEY_ALIAS:-}"
export ANDROID_KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-}"

BUILD_ARGS=(android build --ci)
for t in "${TARGETS[@]}"; do
  BUILD_ARGS+=(--target "$t")
done
if [[ "$APK" -eq 1 ]]; then BUILD_ARGS+=(--apk); fi
if [[ "$AAB" -eq 1 ]]; then BUILD_ARGS+=(--aab); fi

bash "$ROOT/scripts/sync-android-icons.sh"

printf '\n== tauri %s\n' "${BUILD_ARGS[*]}"
npm run tauri -- "${BUILD_ARGS[@]}"

mkdir -p "$OUT_DIR"
# Tauri / Gradle output roots (release).
APK_ROOT="src-tauri/gen/android/app/build/outputs/apk"
AAB_ROOT="src-tauri/gen/android/app/build/outputs/bundle"
COPIED=()

shopt -s nullglob
if [[ "$APK" -eq 1 ]]; then
  for apk in "$APK_ROOT"/*/release/*.apk "$APK_ROOT"/release/*.apk; do
    [[ -f "$apk" ]] || continue
    base="$(basename "$apk")"
    dest="$OUT_DIR/forget-me-note-${VERSION}-${STAMP}-${base}"
    cp -f "$apk" "$dest"
    COPIED+=("$dest")
  done
fi
if [[ "$AAB" -eq 1 ]]; then
  for aab in "$AAB_ROOT"/*/release/*.aab "$AAB_ROOT"/release/*.aab; do
    [[ -f "$aab" ]] || continue
    base="$(basename "$aab")"
    dest="$OUT_DIR/forget-me-note-${VERSION}-${STAMP}-${base}"
    cp -f "$aab" "$dest"
    COPIED+=("$dest")
  done
fi
shopt -u nullglob

if [[ ${#COPIED[@]} -eq 0 ]]; then
  printf 'No APK/AAB found under %s or %s\n' "$APK_ROOT" "$AAB_ROOT" >&2
  exit 1
fi

CHECKSUMS="$OUT_DIR/SHA256SUMS-${VERSION}-${STAMP}.txt"
: >"$CHECKSUMS"
for f in "${COPIED[@]}"; do
  if command -v shasum >/dev/null 2>&1; then
    (cd "$(dirname "$f")" && shasum -a 256 "$(basename "$f")") >>"$CHECKSUMS"
  else
    (cd "$(dirname "$f")" && sha256sum "$(basename "$f")") >>"$CHECKSUMS"
  fi
done

# Optional verify with apksigner when signed + tool present.
if [[ "$SIGNING" -eq 1 ]] && command -v apksigner >/dev/null 2>&1; then
  for f in "${COPIED[@]}"; do
    case "$f" in
      *.apk)
        printf '== apksigner verify %s\n' "$(basename "$f")"
        apksigner verify --verbose "$f" || true
        ;;
    esac
  done
fi

printf '\nArtifacts:\n'
for f in "${COPIED[@]}"; do printf '  %s\n' "$f"; done
printf '  %s\n' "$CHECKSUMS"
if [[ "$SIGNING" -eq 0 ]]; then
  printf '\nNote: artifacts are unsigned (or debug-signed). Installable release APKs need ANDROID_KEYSTORE_*.\n'
fi
