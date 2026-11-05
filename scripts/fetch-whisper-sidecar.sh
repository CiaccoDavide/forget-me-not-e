#!/usr/bin/env bash
# Fetch or build whisper-cli into src-tauri/binaries/ with the Tauri target-triple suffix.
# Usage: ./scripts/fetch-whisper-sidecar.sh [target-triple]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT/src-tauri/binaries"
mkdir -p "$OUT_DIR"

TRIPLE="${1:-}"
if [[ -z "$TRIPLE" ]]; then
  TRIPLE="$(rustc -vV | awk '/^host:/{print $2}')"
fi

DEST="$OUT_DIR/whisper-cli-$TRIPLE"
case "$TRIPLE" in
  *-pc-windows-*|*-windows-*) DEST="${DEST}.exe" ;;
esac

if [[ -x "$DEST" ]] || [[ -f "$DEST" ]]; then
  echo "whisper sidecar already present: $DEST"
  exit 0
fi

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

WHISPER_TAG="${WHISPER_TAG:-v1.7.6}"
OPENWHISPR_TAG="${OPENWHISPR_TAG:-v1.0.0}"

echo "Preparing whisper-cli for $TRIPLE → $DEST"

fetch_url() {
  local url="$1" out="$2"
  echo "Downloading $url"
  curl -fsSL -o "$out" -L "$url"
}

extract_named() {
  # Find whisper-cli / main / whisper.exe inside an archive and copy to DEST
  local archive="$1"
  local dir="$TMP/extract"
  mkdir -p "$dir"
  case "$archive" in
    *.zip) unzip -q "$archive" -d "$dir" ;;
    *.tar.gz|*.tgz) tar -xzf "$archive" -C "$dir" ;;
    *) echo "Unknown archive: $archive" >&2; exit 1 ;;
  esac
  local bin
  bin="$(find "$dir" -type f \( \
      -name 'whisper-cli' -o -name 'whisper-cli.exe' \
      -o -name 'main' -o -name 'main.exe' \
      -o -name 'whisper.exe' -o -name 'whisper' \
      -o -name 'whisper-cpp-*' \
    \) ! -name '*.dll' ! -name '*.so' ! -name '*.dylib' | head -n 1 || true)"
  if [[ -z "$bin" ]]; then
    # Single-file zip (OpenWhispr): pick the only non-dir entry
    bin="$(find "$dir" -type f ! -name '*.txt' ! -name '*.md' | head -n 1 || true)"
  fi
  if [[ -z "$bin" ]]; then
    echo "No whisper binary found in archive" >&2
    find "$dir" -type f | head -n 40 >&2
    return 1
  fi
  cp "$bin" "$DEST"
  chmod +x "$DEST" || true
}

build_from_source() {
  local arch_flag="${1:-}"
  echo "Building whisper.cpp ($WHISPER_TAG) from source…"
  git clone --depth 1 --branch "$WHISPER_TAG" https://github.com/ggml-org/whisper.cpp.git "$TMP/whisper.cpp" \
    || git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git "$TMP/whisper.cpp"
  local cmake_args=(-B build -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF)
  if [[ -n "$arch_flag" ]]; then
    cmake_args+=("-DCMAKE_OSX_ARCHITECTURES=$arch_flag")
  fi
  cmake -S "$TMP/whisper.cpp" "${cmake_args[@]}"
  cmake --build "$TMP/whisper.cpp/build" -j --config Release --target whisper-cli \
    || cmake --build "$TMP/whisper.cpp/build" -j --config Release
  local built
  built="$(find "$TMP/whisper.cpp/build" -type f \( -name 'whisper-cli' -o -name 'whisper-cli.exe' \) | head -n 1 || true)"
  if [[ -z "$built" ]]; then
    built="$(find "$TMP/whisper.cpp/build" -type f -name 'main' | head -n 1 || true)"
  fi
  if [[ -z "$built" ]]; then
    echo "Build succeeded but whisper-cli binary not found" >&2
    exit 1
  fi
  cp "$built" "$DEST"
  chmod +x "$DEST" || true
}

case "$TRIPLE" in
  aarch64-apple-darwin)
    if ! (fetch_url "https://github.com/sjoerdteunisse/whisper.cpp/releases/download/${OPENWHISPR_TAG}/whisper-cpp-darwin-arm64.zip" "$TMP/w.zip" \
      && extract_named "$TMP/w.zip"); then
      build_from_source "arm64"
    fi
    ;;
  x86_64-apple-darwin)
    if ! (fetch_url "https://github.com/sjoerdteunisse/whisper.cpp/releases/download/${OPENWHISPR_TAG}/whisper-cpp-darwin-x64.zip" "$TMP/w.zip" \
      && extract_named "$TMP/w.zip"); then
      build_from_source "x86_64"
    fi
    ;;
  x86_64-unknown-linux-gnu|x86_64-pc-linux-gnu)
    if ! (fetch_url "https://github.com/ggml-org/whisper.cpp/releases/download/b4938/whisper-bin-ubuntu-x64.tar.gz" "$TMP/w.tgz" \
      && extract_named "$TMP/w.tgz"); then
      build_from_source
    fi
    ;;
  aarch64-unknown-linux-gnu)
    if ! (fetch_url "https://github.com/ggml-org/whisper.cpp/releases/download/b4938/whisper-bin-ubuntu-arm64.tar.gz" "$TMP/w.tgz" \
      && extract_named "$TMP/w.tgz"); then
      build_from_source
    fi
    ;;
  x86_64-pc-windows-msvc|x86_64-pc-windows-gnu)
    if ! (fetch_url "https://github.com/ggml-org/whisper.cpp/releases/download/b4938/whisper-bin-x64.zip" "$TMP/w.zip" \
      && extract_named "$TMP/w.zip"); then
      echo "Failed to fetch Windows whisper binary" >&2
      exit 1
    fi
    ;;
  *)
    echo "Unsupported triple $TRIPLE — building from source" >&2
    build_from_source
    ;;
esac

# Keep a triple-less symlink/copy for local docs; Tauri needs the triple-suffixed name.
echo "Installed $DEST"
ls -lh "$DEST"
