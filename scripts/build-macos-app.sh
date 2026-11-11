#!/usr/bin/env bash
# Local Apple Silicon .app for real-device testing (release sidecars, no DMG).
# Usage: npm run build:macos
set -euo pipefail
cd "$(dirname "$0")/.."

npx tauri build \
  --config src-tauri/tauri.release.conf.json \
  --target aarch64-apple-darwin \
  --bundles app

root="${CARGO_TARGET_DIR:-src-tauri/target}"
dir="$root/aarch64-apple-darwin/release/bundle/macos"
app="$dir/Forget me not(e).app"

if [[ ! -d "$app" ]]; then
  printf 'Expected app missing: %s\n' "$app" >&2
  exit 1
fi

open -R "$app"
printf 'Built: %s\n' "$app"
