#!/usr/bin/env bash
# Install cactus-engine into ~/.forgetmenote-app/assist/venv and download the default chat bundle.
# Separate from Needle's cactus-compute venv (both packages import as `cactus`).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSIST="${FORGETMENOTE_ASSIST_DIR:-$HOME/.forgetmenote-app/assist}"
VENV="$ASSIST/venv"
PY="$VENV/bin/python"
PIP="$VENV/bin/pip"
CACTUS="$VENV/bin/cactus"
MODEL_ID="${ASSIST_MODEL_ID:-LiquidAI/LFM2-VL-450M}"
SLUG="$(basename "$MODEL_ID" | tr '[:upper:]' '[:lower:]')"

mkdir -p "$ASSIST/weights"
export CACTUS_TELEMETRY=0
export DO_NOT_TRACK=1
export FORGETMENOTE_ASSIST_DIR="$ASSIST"

echo "Assist runtime dir: $ASSIST"

if [[ ! -x "$PY" ]]; then
  echo "Creating assist venv…"
  python3 -m venv "$VENV"
fi

echo "Installing cactus-engine…"
"$PIP" install -q --upgrade pip
"$PIP" install -q "cactus-engine==2.2.2"

echo "Downloading $MODEL_ID (cq4)…"
# Download into cactus cache, then mirror into assist/weights for stable paths.
(
  cd "$ASSIST"
  "$CACTUS" download "$MODEL_ID" --bits 4
)

# cactus may write {slug}-cq4 or {slug}-cq depending on the bundle.
CACHE=""
DEST_NAME=""
for suffix in cq4 cq; do
  if [[ -d "$HOME/.cache/cactus/weights/${SLUG}-${suffix}" ]]; then
    CACHE="$HOME/.cache/cactus/weights/${SLUG}-${suffix}"
    DEST_NAME="${SLUG}-${suffix}"
    break
  fi
done
if [[ -n "$CACHE" ]]; then
  DEST="$ASSIST/weights/$DEST_NAME"
  mkdir -p "$DEST"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete "$CACHE/" "$DEST/"
  else
    rm -rf "$DEST"
    cp -R "$CACHE" "$DEST"
  fi
fi

cp -f "$ROOT/scripts/assist_cli.py" "$ASSIST/assist_cli.py"
chmod +x "$ASSIST/assist_cli.py"

echo "Verifying…"
"$PY" "$ASSIST/assist_cli.py" <<EOF
{"op":"status","model_id":"$MODEL_ID"}
EOF

echo "Done. Assist cactus runtime ready at $ASSIST"
