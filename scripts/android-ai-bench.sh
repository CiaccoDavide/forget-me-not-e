#!/usr/bin/env bash
# On-device AI benchmark for #146 / ADR-0013.
#
# Builds tools/android-ai-bench (llama.cpp + sherpa-onnx linked in-process)
# for arm64, pushes it with the models to every phone on `adb devices`, runs
# one Assist-style prompt per GGUF and one Whisper transcription per size, and
# writes docs/benchmarks/android-ai-<date>.{jsonl,md}.
#
# Usage:
#   scripts/android-ai-bench.sh              # all connected phones
#   scripts/android-ai-bench.sh --serial X   # one phone
#   scripts/android-ai-bench.sh --quick      # smallest models only
#   scripts/android-ai-bench.sh --size-only  # APK size impact, no phone needed
#   scripts/android-ai-bench.sh --keep       # leave models on the phone
#   scripts/android-ai-bench.sh --only llm   # just llama.cpp (or: --only asr)
#   scripts/android-ai-bench.sh --report-only  # rebuild today's .md from the .jsonl
#   scripts/android-ai-bench.sh --llm Qwen3.5-4B-Q4_K_M.gguf  # one catalog GGUF only
#
# Phone setup: Developer options → USB debugging on, unlock, accept the RSA
# prompt, keep it unplugged from power if you want battery-realistic numbers.
# Models are cached in ~/.cache/fmn-ai-bench (≈ 5 GB for the full set).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=/dev/null
. "$ROOT/scripts/android-env.sh"
ADB="$ANDROID_HOME/platform-tools/adb"
CACHE="${FMN_BENCH_CACHE:-$HOME/.cache/fmn-ai-bench}"
BENCH="$ROOT/tools/android-ai-bench"
TARGET=aarch64-linux-android
REMOTE=/data/local/tmp/fmn-ai-bench
DATE="$(date +%Y-%m-%d)"
OUT_DIR="$ROOT/docs/benchmarks"
JSONL="$OUT_DIR/android-ai-$DATE.jsonl"
MD="$OUT_DIR/android-ai-$DATE.md"

SERIAL="" QUICK=0 SIZE_ONLY=0 KEEP=0 ONLY="" REPORT_ONLY=0 LLM_ONE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --serial) SERIAL="$2"; shift 2 ;;
    --quick) QUICK=1; shift ;;
    --size-only) SIZE_ONLY=1; shift ;;
    --keep) KEEP=1; shift ;;
    --only) ONLY="$2"; shift 2 ;;
    --report-only) REPORT_ONLY=1; shift ;;
    --llm) LLM_ONE="$2"; ONLY=llm; shift 2 ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

export CXX_aarch64_linux_android="${NDK_PREBUILT}/aarch64-linux-android24-clang++"
export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="${NDK_PREBUILT}/aarch64-linux-android24-clang"
export ANDROID_API_LEVEL=24

fsize() { stat -f%z "$1" 2>/dev/null || stat -c%s "$1"; }
mb() { awk -v b="$1" 'BEGIN { printf "%.1f", b / 1048576 }'; }
gz() { gzip -9c "$1" | wc -c | tr -d ' '; }

# build <all|none|llm|asr> <target-subdir>
build() {
  local features="$1" dir="$2"
  local args=(--release --target "$TARGET" --target-dir "$BENCH/target/$dir")
  case "$features" in
    all) ;;
    none) args+=(--no-default-features) ;;
    *) args+=(--no-default-features --features "$features") ;;
  esac
  (cd "$BENCH" && cargo build -q "${args[@]}")
}

size_report() {
  echo "== Native size impact (arm64-v8a, stripped)"
  build none size-none
  build llm size-llm
  build asr size-asr
  local base llm asr rel
  base="$BENCH/target/size-none/$TARGET/release/fmn-ai-bench"
  llm="$BENCH/target/size-llm/$TARGET/release/fmn-ai-bench"
  asr="$BENCH/target/size-asr/$TARGET/release/fmn-ai-bench"
  rel="$BENCH/target/size-asr/$TARGET/release"
  local d_llm=$(( $(fsize "$llm") - $(fsize "$base") ))
  local d_llm_gz=$(( $(gz "$llm") - $(gz "$base") ))
  local d_asr=$(( $(fsize "$asr") - $(fsize "$base") + $(fsize "$rel/libsherpa-onnx-c-api.so") + $(fsize "$rel/libonnxruntime.so") ))
  local d_asr_gz=$(( $(gz "$asr") - $(gz "$base") + $(gz "$rel/libsherpa-onnx-c-api.so") + $(gz "$rel/libonnxruntime.so") ))
  {
    echo "| Engine | In APK (uncompressed .so, minSdk 24) | Compressed (≈ download) |"
    echo "| --- | --- | --- |"
    echo "| llama.cpp (CPU, static) | $(mb $d_llm) MB | $(mb $d_llm_gz) MB |"
    echo "| sherpa-onnx + onnxruntime | $(mb $d_asr) MB | $(mb $d_asr_gz) MB |"
    echo "| **Both** | **$(mb $((d_llm + d_asr))) MB** | **$(mb $((d_llm_gz + d_asr_gz))) MB** |"
  } | tee "$OUT_DIR/.size.md"
}

report() {
python3 - "$JSONL" "$OUT_DIR/.size.md" "$MD" <<'PY'
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
size = open(sys.argv[2]).read()
out = ["# Android on-device AI benchmark (#146)", "",
       "Engines linked in-process (no sidecars), 4 threads, CPU only, run via `adb shell` by `scripts/android-ai-bench.sh`.", ""]
out += ["## Assist — llama.cpp", "",
        "| Device | SoC | RAM | Model | Load | Prompt tok/s | TTFT | Gen tok/s | Peak RSS | Battery °C |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
for r in rows:
    if r.get("engine") == "llama.cpp":
        out.append(f"| {r['device']} | {r['soc']} | {r['ram_gb']} GB | {r['model']} | {r['load_ms']/1000:.1f} s | {r['prompt_tok_s']} | {r['ttft_ms']/1000:.2f} s ({r['prompt_tokens']} tok) | {r['gen_tok_s']} | {r['peak_rss_mb']} MB | {r['battery_c'][0]}→{r['battery_c'][1]} |")
out += ["", "## Dictation — sherpa-onnx Whisper (int8)", "",
        "| Device | SoC | Model | Load | Audio | Decode | RTF | Peak RSS | Text |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
for r in rows:
    if r.get("engine") == "sherpa-onnx":
        out.append(f"| {r['device']} | {r['soc']} | whisper-{str(r['model']).removeprefix('w-')} | {r['load_ms']/1000:.1f} s | {r['audio_s']} s | {r['decode_ms']/1000:.2f} s | {r['rtf']} | {r['peak_rss_mb']} MB | {r['text'][:60]} |")
errors = [r for r in rows if "error" in r]
if errors:
    out += ["", "## Errors", ""] + [f"- {r.get('device')}: {r['error']}" for r in errors]
out += ["", "## APK size impact (arm64-v8a)", "", size.strip(), ""]
open(sys.argv[3], "w").write("\n".join(out))
print("\n".join(out))
PY
  echo
  echo "Wrote $MD and $JSONL"
}

mkdir -p "$OUT_DIR" "$CACHE"
if [[ $REPORT_ONLY -eq 1 ]]; then report; exit 0; fi
size_report
[[ $SIZE_ONLY -eq 1 ]] && exit 0

# ---------------------------------------------------------------- models
fetch_gguf() {
  local id="$1" line repo sha url dest
  line="$(python3 - "$ROOT/src-tauri/catalog/llama-models.json" "$id" <<'PY'
import json, sys
m = next(m for m in json.load(open(sys.argv[1]))["models"] if m["id"] == sys.argv[2])
print(m["repo"], m["file"], m["sha256"])
PY
)"
  read -r repo file sha <<<"$line"
  dest="$CACHE/$file"
  url="https://huggingface.co/$repo/resolve/main/$file"
  if [[ ! -f "$dest" ]] || [[ "$(shasum -a 256 "$dest" | cut -d' ' -f1)" != "$sha" ]]; then
    echo "   downloading $file"
    curl -fL --retry 3 -C - -o "$dest" "$url"
    [[ "$(shasum -a 256 "$dest" | cut -d' ' -f1)" == "$sha" ]] || { echo "sha256 mismatch: $file" >&2; exit 1; }
  fi
  echo "$dest"
}

fetch_whisper() {
  local size="$1" dir="$CACHE/sherpa-onnx-whisper-$1"
  if [[ ! -f "$dir/$size-encoder.int8.onnx" ]]; then
    echo "   downloading whisper-$size" >&2
    curl -fL --retry 3 -o "$CACHE/w-$size.tar.bz2" \
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-$size.tar.bz2" >&2
    tar xjf "$CACHE/w-$size.tar.bz2" -C "$CACHE"
    rm -f "$CACHE/w-$size.tar.bz2"
  fi
  echo "$dir"
}

LLMS=("Qwen3.5-0.8B-Q4_K_M.gguf" "Qwen3.5-2B-Q4_K_M.gguf" "Qwen3.5-4B-Q4_K_M.gguf")
WHISPERS=(tiny base small)
if [[ $QUICK -eq 1 ]]; then LLMS=("Qwen3.5-0.8B-Q4_K_M.gguf"); WHISPERS=(tiny); fi
if [[ -n "$LLM_ONE" ]]; then LLMS=("$LLM_ONE"); fi
if [[ "$ONLY" == llm ]]; then WHISPERS=(); fi
if [[ "$ONLY" == asr ]]; then LLMS=(); fi

echo "== Models (cache: $CACHE)"
LLM_PATHS=() WHISPER_DIRS=()
for id in ${LLMS[@]+"${LLMS[@]}"}; do LLM_PATHS+=("$(fetch_gguf "$id" | tail -1)"); done
for s in ${WHISPERS[@]+"${WHISPERS[@]}"}; do WHISPER_DIRS+=("$(fetch_whisper "$s")"); done

echo "== Build bench (llama.cpp + sherpa-onnx)"
build all full
REL="$BENCH/target/full/$TARGET/release"

# --------------------------------------------------------------- devices
DEVICES=()
while read -r d; do [[ -n "$d" ]] && DEVICES+=("$d"); done \
  < <("$ADB" devices | awk 'NR>1 && $2=="device" {print $1}')
if [[ -n "$SERIAL" ]]; then DEVICES=("$SERIAL"); fi
if [[ ${#DEVICES[@]} -eq 0 ]]; then
  echo "No phone found. Plug it in, enable USB debugging, accept the prompt, then re-run." >&2
  exit 1
fi

for dev in "${DEVICES[@]}"; do
  A=("$ADB" -s "$dev")
  model="$("${A[@]}" shell getprop ro.product.model | tr -d '\r')"
  maker="$("${A[@]}" shell getprop ro.product.manufacturer | tr -d '\r')"
  soc="$("${A[@]}" shell getprop ro.soc.model | tr -d '\r')"
  [[ -z "$soc" ]] && soc="$("${A[@]}" shell getprop ro.board.platform | tr -d '\r')"
  android="$("${A[@]}" shell getprop ro.build.version.release | tr -d '\r')"
  abi="$("${A[@]}" shell getprop ro.product.cpu.abi | tr -d '\r')"
  ram_kb="$("${A[@]}" shell "grep MemTotal /proc/meminfo" | awk '{print $2}')"
  ram_gb="$(awk -v k="$ram_kb" 'BEGIN { printf "%.0f", k / 1048576 }')"
  echo "== $maker $model ($soc, ${ram_gb} GB, Android $android, $abi)"
  if [[ "$abi" != "arm64-v8a" ]]; then echo "   skipping: needs arm64-v8a" >&2; continue; fi

  "${A[@]}" shell "mkdir -p $REMOTE" >/dev/null
  "${A[@]}" push -q "$REL/fmn-ai-bench" "$REL/libsherpa-onnx-c-api.so" "$REL/libonnxruntime.so" "$REMOTE/"
  "${A[@]}" shell "chmod 755 $REMOTE/fmn-ai-bench"
  "${A[@]}" shell svc power stayon usb >/dev/null 2>&1 || true

  info="{\"device\":\"$maker $model\",\"soc\":\"$soc\",\"ram_gb\":$ram_gb,\"android\":\"$android\"}"
  run() {
    local temp_before temp_after line
    temp_before="$("${A[@]}" shell dumpsys battery | awk -F': ' '/temperature/ {print $2/10; exit}' | tr -d '\r')"
    line="$("${A[@]}" shell "cd $REMOTE && LD_LIBRARY_PATH=$REMOTE ./fmn-ai-bench $*" | tr -d '\r' | tail -1)"
    temp_after="$("${A[@]}" shell dumpsys battery | awk -F': ' '/temperature/ {print $2/10; exit}' | tr -d '\r')"
    python3 -c 'import json,sys; r=json.loads(sys.argv[1]); r.update(json.loads(sys.argv[2])); r["battery_c"]=[sys.argv[3], sys.argv[4]]; print(json.dumps(r, ensure_ascii=False))' \
      "$line" "$info" "$temp_before" "$temp_after" | tee -a "$JSONL"
  }

  for p in ${LLM_PATHS[@]+"${LLM_PATHS[@]}"}; do
    f="$(basename "$p")"
    need_mb=$(( $(fsize "$p") / 1048576 ))
    # toybox df has no -m; -k works everywhere.
    free_mb="$("${A[@]}" shell "df -k /data/local/tmp | tail -1" | awk '{print int($4 / 1024)}')"
    # 8 GB phones report ~7.3–7.6 GB of MemTotal.
    if [[ "$f" == Qwen3.5-4B* && "$ram_kb" -lt 7000000 ]]; then echo "   skip $f: needs an 8 GB phone"; continue; fi
    if [[ "${free_mb:-0}" -lt $((need_mb + 500)) ]]; then echo "   skip $f: not enough free storage"; continue; fi
    echo "   llm $f"
    if ! "${A[@]}" push -q "$p" "$REMOTE/$f"; then echo "   push failed: $f (USB dropped?)" >&2; continue; fi
    run llm "$REMOTE/$f" --tokens 128 --threads 4 || true
    [[ $KEEP -eq 1 ]] || "${A[@]}" shell rm -f "$REMOTE/$f"
  done

  for d in ${WHISPER_DIRS[@]+"${WHISPER_DIRS[@]}"}; do
    s="$(basename "$d" | sed 's/sherpa-onnx-whisper-//')"
    echo "   asr whisper-$s"
    "${A[@]}" shell "mkdir -p $REMOTE/w-$s"
    if ! "${A[@]}" push -q "$d/$s-encoder.int8.onnx" "$d/$s-decoder.int8.onnx" "$d/$s-tokens.txt" "$d/test_wavs/0.wav" "$REMOTE/w-$s/"; then
      echo "   push failed: whisper-$s (USB dropped?)" >&2; continue
    fi
    run asr "$REMOTE/w-$s/$s-encoder.int8.onnx" "$REMOTE/w-$s/$s-decoder.int8.onnx" \
      "$REMOTE/w-$s/$s-tokens.txt" "$REMOTE/w-$s/0.wav" --threads 4 --lang en || true
    [[ $KEEP -eq 1 ]] || "${A[@]}" shell rm -rf "$REMOTE/w-$s"
  done

  "${A[@]}" shell svc power stayon false >/dev/null 2>&1 || true
  [[ $KEEP -eq 1 ]] || "${A[@]}" shell rm -rf "$REMOTE"
done
report

