#!/usr/bin/env bash
# Fetch sherpa-onnx-offline-tts into src-tauri/binaries/ with the Tauri target-triple suffix (#85).
# Usage: ./scripts/fetch-tts-sidecar.sh [target-triple]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/src-tauri/binaries"
mkdir -p "$OUT_DIR"

TRIPLE="${1:-}"
if [[ -z "$TRIPLE" ]]; then
  TRIPLE="$(rustc -vV | awk '/^host:/{print $2}')"
fi

DEST="$OUT_DIR/sherpa-onnx-offline-tts-$TRIPLE"
case "$TRIPLE" in
  *-pc-windows-*|*-windows-*) DEST="${DEST}.exe" ;;
esac

if [[ -x "$DEST" ]] || [[ -f "$DEST" ]]; then
  echo "tts sidecar already present: $DEST"
  exit 0
fi

# Pin: sherpa-onnx v2.0.1 static CPU builds (self-contained; no ONNX Runtime dylibs).
SHERPA_TAG="${SHERPA_TAG:-v2.0.1}"
BASE="https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_TAG}"

# name|sha256
archive_for_triple() {
  case "$1" in
    aarch64-apple-darwin)
      echo "sherpa-onnx-v2.0.1-osx-arm64-static.tar.bz2|b50c214d939e22c7cd776ed6efc35c7d58dba943762bbd72438a638468cec1b6"
      ;;
    x86_64-apple-darwin)
      echo "sherpa-onnx-v2.0.1-osx-x64-static.tar.bz2|745660d30b3c2fab4aafba1838b2f01e04d2c0c6b92d61bfe6e64d72ee110372"
      ;;
    x86_64-unknown-linux-gnu|x86_64-pc-linux-gnu)
      echo "sherpa-onnx-v2.0.1-linux-x64-static.tar.bz2|8b34cf773b65e4be3e7ace12fb6a65fcd8f4e8fe06516ae9b7bcaf405dcb308c"
      ;;
    x86_64-pc-windows-msvc|x86_64-pc-windows-gnu)
      echo "sherpa-onnx-v2.0.1-win-x64-static-MT-Release.tar.bz2|58c810ac46f20e3828968175606063a31df4cff21a1931fe5b69a03e70c5a5b7"
      ;;
    *)
      echo "Unsupported triple $1 (need macOS arm64/x64, Linux x64, or Windows x64)" >&2
      exit 1
      ;;
  esac
}

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

meta="$(archive_for_triple "$TRIPLE")"
ARCHIVE="${meta%%|*}"
EXPECT_SHA="${meta##*|}"
URL="$BASE/$ARCHIVE"

echo "Fetching $URL → $DEST"
curl -fsSL -o "$TMP/$ARCHIVE" -L "$URL"
GOT_SHA="$(shasum -a 256 "$TMP/$ARCHIVE" | awk '{print $1}')"
if [[ "$GOT_SHA" != "$EXPECT_SHA" ]]; then
  echo "SHA-256 mismatch for $ARCHIVE" >&2
  echo "  expected $EXPECT_SHA" >&2
  echo "  got      $GOT_SHA" >&2
  exit 1
fi

tar -xjf "$TMP/$ARCHIVE" -C "$TMP"
BIN="$(find "$TMP" -type f -name 'sherpa-onnx-offline-tts' -o -name 'sherpa-onnx-offline-tts.exe' | head -n 1 || true)"
if [[ -z "$BIN" ]]; then
  echo "sherpa-onnx-offline-tts not found in $ARCHIVE" >&2
  find "$TMP" -type f | head -n 40 >&2
  exit 1
fi
cp "$BIN" "$DEST"
chmod +x "$DEST" || true
echo "Installed $DEST"
ls -lh "$DEST"
