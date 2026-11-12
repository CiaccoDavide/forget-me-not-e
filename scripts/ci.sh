#!/usr/bin/env bash
# Local CI (#56): everything a push to main should pass. Run: npm run ci
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$*"; }

step "typecheck";        npm run --silent typecheck
step "lint";             npm run --silent lint
step "inline-styles";    node scripts/check-inline-styles.mjs
step "selftests";        npm test --silent
step "build";            npx vite build --logLevel warn
step "fetch-tts script"; bash -n scripts/fetch-tts-sidecar.sh
step "release-android script"; bash -n scripts/release-android.sh
step "android-debug-apk script"; bash -n scripts/android-debug-apk.sh
step "android-env script"; bash -n scripts/android-env.sh
step "android-with-env script"; bash -n scripts/android-with-env.sh
step "sync-android-icons script"; bash -n scripts/sync-android-icons.sh
step "cargo fmt";        (cd src-tauri && cargo fmt --check)
step "cargo clippy";     (cd src-tauri && cargo clippy --quiet --all-targets -- -D warnings)
step "cargo test";       (cd src-tauri && cargo test --quiet)

# Android target compile when the NDK / rustup target is present (#149).
# Skip with a notice otherwise so desktop-only machines stay green.
step "android aarch64 check (optional)"
if rustup target list --installed 2>/dev/null | grep -qx 'aarch64-linux-android'; then
  # shellcheck disable=SC1091
  . "$(dirname "$0")/android-env.sh"
  (cd src-tauri && cargo check --quiet --target aarch64-linux-android)
else
  printf 'skip: rustup target aarch64-linux-android not installed\n'
fi

printf '\nAll checks passed.\n'
