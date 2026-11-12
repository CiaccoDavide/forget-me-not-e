#!/usr/bin/env bash
# Copy Tauri-generated Android launcher icons into gen/android so APKs use the
# forget-me-not artwork instead of the stock Android Studio / Tauri placeholders.
#
# Source of truth: src-tauri/icons/android/ (from `npx tauri icon …`).
# Destination:    src-tauri/gen/android/app/src/main/res/
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/src-tauri/icons/android"
DST="$ROOT/src-tauri/gen/android/app/src/main/res"

if [[ ! -d "$SRC/mipmap-xxxhdpi" ]]; then
  printf 'Missing %s — run: npx tauri icon src-tauri/icons/app-icon-source.png\n' "$SRC" >&2
  exit 1
fi
if [[ ! -d "$DST" ]]; then
  printf 'Missing %s — run: npm run tauri -- android init --ci\n' "$DST" >&2
  exit 1
fi

for dens in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  mkdir -p "$DST/mipmap-$dens"
  cp -f "$SRC/mipmap-$dens/ic_launcher.png" "$DST/mipmap-$dens/"
  cp -f "$SRC/mipmap-$dens/ic_launcher_round.png" "$DST/mipmap-$dens/"
  cp -f "$SRC/mipmap-$dens/ic_launcher_foreground.png" "$DST/mipmap-$dens/"
done

mkdir -p "$DST/mipmap-anydpi-v26"
cp -f "$SRC/mipmap-anydpi-v26/ic_launcher.xml" "$DST/mipmap-anydpi-v26/"

# Adaptive background: black matches the flower artwork (not the default green grid).
mkdir -p "$DST/values"
cat > "$DST/values/ic_launcher_background.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">#000000</color>
</resources>
EOF

# Stock Android Studio vectors override mipmaps — remove them.
rm -f "$DST/drawable/ic_launcher_background.xml"
rm -f "$DST/drawable-v24/ic_launcher_foreground.xml"
rmdir "$DST/drawable-v24" 2>/dev/null || true
# Keep drawable/ if other assets remain.
if [[ -d "$DST/drawable" ]] && [[ -z "$(ls -A "$DST/drawable" 2>/dev/null || true)" ]]; then
  rmdir "$DST/drawable" 2>/dev/null || true
fi

# Keep icons/android background in sync for the next `tauri icon` consumers.
mkdir -p "$SRC/values"
cat > "$SRC/values/ic_launcher_background.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">#000000</color>
</resources>
EOF

printf 'Synced Android launcher icons → %s\n' "$DST"
