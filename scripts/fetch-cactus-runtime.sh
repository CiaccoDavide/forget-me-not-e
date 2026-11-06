#!/usr/bin/env bash
# Install cactus-compute into ~/.forgetmenote-app/cactus/venv and download Needle 3 + Whistle weights.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUNTIME="${FORGETMENOTE_CACTUS_DIR:-$HOME/.forgetmenote-app/cactus}"
VENV="$RUNTIME/venv"
PY="$VENV/bin/python"
PIP="$VENV/bin/pip"
CACTUS="$VENV/bin/cactus"

mkdir -p "$RUNTIME"
export CACTUS_TELEMETRY=0
export DO_NOT_TRACK=1
export FORGETMENOTE_CACTUS_DIR="$RUNTIME"

echo "Cactus runtime dir: $RUNTIME"

if [[ ! -x "$PY" ]]; then
  echo "Creating venv…"
  python3 -m venv "$VENV"
fi

echo "Installing cactus-compute…"
"$PIP" install -q --upgrade pip
"$PIP" install -q "cactus-compute>=4.0.1"

echo "Downloading needle3.cact…"
"$CACTUS" download needle3 --out "$RUNTIME"
echo "Downloading whistle.cact…"
"$CACTUS" download whistle --out "$RUNTIME"

# Normalize filenames if download nested them
if [[ ! -f "$RUNTIME/needle3.cact" ]]; then
  found="$(find "$RUNTIME" -name 'needle3.cact' -type f | head -1 || true)"
  if [[ -n "$found" ]]; then
    cp -f "$found" "$RUNTIME/needle3.cact"
  fi
fi
if [[ ! -f "$RUNTIME/whistle.cact" ]]; then
  found="$(find "$RUNTIME" -name 'whistle.cact' -type f | head -1 || true)"
  if [[ -n "$found" ]]; then
    cp -f "$found" "$RUNTIME/whistle.cact"
  fi
fi

cp -f "$ROOT/scripts/needle_cli.py" "$RUNTIME/needle_cli.py"
chmod +x "$RUNTIME/needle_cli.py"

echo "Verifying…"
"$PY" "$RUNTIME/needle_cli.py" <<'EOF'
{"op":"status"}
EOF

echo "Done. Runtime ready at $RUNTIME"
