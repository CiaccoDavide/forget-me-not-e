#!/usr/bin/env bash
# Build llama-server (llama.cpp) into src-tauri/binaries/ with the Tauri target-triple suffix (#72).
# Requires git + cmake (macOS: brew install cmake). Metal is enabled on macOS.
# Usage: ./scripts/fetch-llama-sidecar.sh [target-triple]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/src-tauri/binaries"
mkdir -p "$OUT_DIR"

TRIPLE="${1:-}"
if [[ -z "$TRIPLE" ]]; then
  TRIPLE="$(rustc -vV | awk '/^host:/{print $2}')"
fi

DEST="$OUT_DIR/llama-server-$TRIPLE"
case "$TRIPLE" in
  *-pc-windows-*|*-windows-*) DEST="${DEST}.exe" ;;
esac

if [[ -x "$DEST" ]] || [[ -f "$DEST" ]]; then
  echo "llama-server already present: $DEST"
  exit 0
fi

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

LLAMA_TAG="${LLAMA_TAG:-b11909}"

echo "Preparing llama-server for $TRIPLE → $DEST"

build_from_source() {
  local arch_flag="${1:-}"
  echo "Building llama.cpp ($LLAMA_TAG) from source…"
  # Pinned release; fail instead of silently building an unpinned HEAD.
  git clone --depth 1 --branch "$LLAMA_TAG" https://github.com/ggml-org/llama.cpp.git "$TMP/llama.cpp"
  local cmake_args=(-B "$TMP/llama.cpp/build" -DGGML_NATIVE=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF)
  case "$TRIPLE" in
    *linux*) cmake_args=(-B "$TMP/llama.cpp/build" -DGGML_NATIVE=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF) ;;
    *windows*) cmake_args=(-B "$TMP/llama.cpp/build" -DGGML_NATIVE=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF) ;;
  esac
  if [[ -n "$arch_flag" ]]; then
    cmake_args+=("-DCMAKE_OSX_ARCHITECTURES=$arch_flag")
  fi
  cmake -S "$TMP/llama.cpp" "${cmake_args[@]}"
  cmake --build "$TMP/llama.cpp/build" -j --config Release --target llama-server
  local bin
  bin="$(find "$TMP/llama.cpp/build" -type f \( -name 'llama-server' -o -name 'llama-server.exe' \) | head -n 1)"
  if [[ -z "$bin" ]]; then
    echo "llama-server binary not found after build" >&2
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
