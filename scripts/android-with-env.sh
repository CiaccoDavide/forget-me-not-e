#!/usr/bin/env bash
# Run a command with Android/NDK env loaded (for `npm run android:build`, etc.).
# Usage: bash scripts/android-with-env.sh <cmd> [args…]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
. "$ROOT/scripts/android-env.sh"
cd "$ROOT"
# Keep launcher icons on the forget-me-not artwork (gen/android can drift).
bash "$ROOT/scripts/sync-android-icons.sh"
exec "$@"
