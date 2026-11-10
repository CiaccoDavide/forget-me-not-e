#!/usr/bin/env bash
# Local CI (#56): everything a push to main should pass. Run: npm run ci
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$*"; }

step "typecheck";        npm run --silent typecheck
step "lint";             npm run --silent lint
step "selftests";        npm test --silent
step "build";            npx vite build --logLevel warn
step "fetch-tts script"; bash -n scripts/fetch-tts-sidecar.sh
step "cargo fmt";        (cd src-tauri && cargo fmt --check)
step "cargo clippy";     (cd src-tauri && cargo clippy --quiet --all-targets -- -D warnings)
step "cargo test";       (cd src-tauri && cargo test --quiet)

printf '\nAll checks passed.\n'
