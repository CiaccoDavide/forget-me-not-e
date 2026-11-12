#!/usr/bin/env bash
# Shared Android / NDK environment for Tauri mobile builds.
# Source from other scripts:  . "$(dirname "$0")/android-env.sh"
#
# Fixes vendored OpenSSL (`git2` / openssl-src) looking for
# `$TARGET-ranlib` which modern NDKs no longer ship under that name.
set -euo pipefail

if [[ -z "${ANDROID_HOME:-}" ]]; then
  if [[ -d "${HOME}/Library/Android/sdk" ]]; then
    export ANDROID_HOME="${HOME}/Library/Android/sdk"
  elif [[ -d "${HOME}/Android/Sdk" ]]; then
    export ANDROID_HOME="${HOME}/Android/Sdk"
  else
    printf 'ANDROID_HOME is unset and no SDK found under ~/Library/Android/sdk or ~/Android/Sdk\n' >&2
    return 1 2>/dev/null || exit 1
  fi
fi

if [[ -z "${NDK_HOME:-}" ]]; then
  if [[ -d "${ANDROID_HOME}/ndk" ]]; then
    # Prefer the highest version directory (lexicographic works for NDK version names).
    NDK_HOME="$(ls -1 "${ANDROID_HOME}/ndk" | sort | tail -1)"
    export NDK_HOME="${ANDROID_HOME}/ndk/${NDK_HOME}"
  else
    printf 'No NDK under %s/ndk — install via Android Studio SDK Manager\n' "$ANDROID_HOME" >&2
    return 1 2>/dev/null || exit 1
  fi
fi

export ANDROID_NDK_HOME="${ANDROID_NDK_HOME:-$NDK_HOME}"
export ANDROID_NDK_ROOT="${ANDROID_NDK_ROOT:-$NDK_HOME}"

if [[ -z "${JAVA_HOME:-}" && -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
fi

# Host prebuilt dir (darwin-x86_64 is used even on Apple Silicon).
NDK_PREBUILT=""
for host in darwin-x86_64 darwin-arm64 linux-x86_64; do
  candidate="${NDK_HOME}/toolchains/llvm/prebuilt/${host}/bin"
  if [[ -d "$candidate" ]]; then
    NDK_PREBUILT="$candidate"
    break
  fi
done
if [[ -z "$NDK_PREBUILT" ]]; then
  printf 'NDK llvm prebuilt bin not found under %s/toolchains/llvm/prebuilt\n' "$NDK_HOME" >&2
  return 1 2>/dev/null || exit 1
fi

# Wrapper dir with `$triple-ranlib` / `$triple-ar` → llvm-* (openssl-src / make).
# Keep it under the repo (gitignored via src-tauri/target) so /tmp disk pressure
# cannot break the toolchain PATH mid-build.
_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
WRAP_DIR="${_SCRIPT_DIR}/../src-tauri/target/ndk-wrap"
mkdir -p "$WRAP_DIR"
for triple in aarch64-linux-android armv7a-linux-androideabi i686-linux-android x86_64-linux-android; do
  ln -sfn "${NDK_PREBUILT}/llvm-ranlib" "${WRAP_DIR}/${triple}-ranlib"
  ln -sfn "${NDK_PREBUILT}/llvm-ar" "${WRAP_DIR}/${triple}-ar"
done
# armv7 rust target uses a different triple than the NDK clang prefix.
ln -sfn "${NDK_PREBUILT}/llvm-ranlib" "${WRAP_DIR}/armv7-linux-androideabi-ranlib"
ln -sfn "${NDK_PREBUILT}/llvm-ar" "${WRAP_DIR}/armv7-linux-androideabi-ar"
# cc-rs / ring look for `$triple-clang` without an API level; NDK only ships `*24-clang`.
ln -sfn "${NDK_PREBUILT}/aarch64-linux-android24-clang" "${WRAP_DIR}/aarch64-linux-android-clang"
ln -sfn "${NDK_PREBUILT}/armv7a-linux-androideabi24-clang" "${WRAP_DIR}/armv7-linux-androideabi-clang"
ln -sfn "${NDK_PREBUILT}/armv7a-linux-androideabi24-clang" "${WRAP_DIR}/armv7a-linux-androideabi-clang"
ln -sfn "${NDK_PREBUILT}/i686-linux-android24-clang" "${WRAP_DIR}/i686-linux-android-clang"
ln -sfn "${NDK_PREBUILT}/x86_64-linux-android24-clang" "${WRAP_DIR}/x86_64-linux-android-clang"

export PATH="${WRAP_DIR}:${NDK_PREBUILT}:${PATH}"

# Help cargo / cc-rs pick NDK clang (minSdk 24).
export CC_aarch64_linux_android="${CC_aarch64_linux_android:-${NDK_PREBUILT}/aarch64-linux-android24-clang}"
export CC_armv7_linux_androideabi="${CC_armv7_linux_androideabi:-${NDK_PREBUILT}/armv7a-linux-androideabi24-clang}"
export CC_i686_linux_android="${CC_i686_linux_android:-${NDK_PREBUILT}/i686-linux-android24-clang}"
export CC_x86_64_linux_android="${CC_x86_64_linux_android:-${NDK_PREBUILT}/x86_64-linux-android24-clang}"
export AR_aarch64_linux_android="${AR_aarch64_linux_android:-${NDK_PREBUILT}/llvm-ar}"
export AR_armv7_linux_androideabi="${AR_armv7_linux_androideabi:-${NDK_PREBUILT}/llvm-ar}"
export AR_i686_linux_android="${AR_i686_linux_android:-${NDK_PREBUILT}/llvm-ar}"
export AR_x86_64_linux_android="${AR_x86_64_linux_android:-${NDK_PREBUILT}/llvm-ar}"
export RANLIB_aarch64_linux_android="${RANLIB_aarch64_linux_android:-${NDK_PREBUILT}/llvm-ranlib}"
export RANLIB_armv7_linux_androideabi="${RANLIB_armv7_linux_androideabi:-${NDK_PREBUILT}/llvm-ranlib}"
export RANLIB_i686_linux_android="${RANLIB_i686_linux_android:-${NDK_PREBUILT}/llvm-ranlib}"
export RANLIB_x86_64_linux_android="${RANLIB_x86_64_linux_android:-${NDK_PREBUILT}/llvm-ranlib}"

printf 'Android env: ANDROID_HOME=%s\n' "$ANDROID_HOME"
printf '             NDK_HOME=%s\n' "$NDK_HOME"
printf '             JAVA_HOME=%s\n' "${JAVA_HOME:-unset}"
