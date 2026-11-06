#!/usr/bin/env bash
# Fetch or build llama-cli into src-tauri/binaries/ with the Tauri target-triple suffix.
# Usage: ./scripts/fetch-llama-sidecar.sh [target-triple]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/src-tauri/binaries"
mkdir -p "$OUT_DIR"

TRIPLE="${1:-}"
if [[ -z "$TRIPLE" ]]; then
  TRIPLE="$(rustc -vV | awk '/^host:/{print $2}')"
fi

DEST="$OUT_DIR/llama-cli-$TRIPLE"
case "$TRIPLE" in
  *-pc-windows-*|*-windows-*) DEST="${DEST}.exe" ;;
esac

if [[ -x "$DEST" ]] || [[ -f "$DEST" ]]; then
  echo "llama sidecar already present: $DEST"
  exit 0
fi

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

LLAMA_TAG="${LLAMA_TAG:-b7461}"

echo "Preparing llama-cli for $TRIPLE → $DEST"

build_from_source() {
  local arch_flag="${1:-}"
  echo "Building llama.cpp ($LLAMA_TAG) from source…"
  git clone --depth 1 --branch "$LLAMA_TAG" https://github.com/ggml-org/llama.cpp.git "$TMP/llama.cpp" \
    || git clone --depth 1 https://github.com/ggml-org/llama.cpp.git "$TMP/llama.cpp"
  local cmake_args=(-B build -DGGML_METAL=ON -DLLAMA_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF)
  case "$TRIPLE" in
    *linux*) cmake_args=(-B build -DLLAMA_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF) ;;
    *windows*) cmake_args=(-B build -DLLAMA_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF) ;;
  esac
  if [[ -n "$arch_flag" ]]; then
    cmake_args+=("-DCMAKE_OSX_ARCHITECTURES=$arch_flag")
  fi
  cmake -S "$TMP/llama.cpp" "${cmake_args[@]}"
  cmake --build "$TMP/llama.cpp/build" -j --config Release --target llama-cli \
    || cmake --build "$TMP/llama.cpp/build" -j --config Release --target main
  local bin
  bin="$(find "$TMP/llama.cpp/build" -type f \( -name 'llama-cli' -o -name 'llama-cli.exe' -o -name 'main' -o -name 'main.exe' \) | head -n 1)"
  if [[ -z "$bin" ]]; then
    echo "llama-cli binary not found after build" >&2
    exit 1
  fi
  cp "$bin" "$DEST"
  chmod +x "$DEST" || true
}

case "$TRIPLE" in
  aarch64-apple-darwin) build_from_source arm64 ;;
  x86_64-apple-darwin) build_from_source x86_64 ;;
  *) build_from_source ;;
esac

echo "Done: $DEST"
