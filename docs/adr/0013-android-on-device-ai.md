# ADR-0013: On-device AI engines on Android

## Status

Accepted (#146). Direction from desk research (2026-11-11), confirmed by an in-process prototype and benchmarks on two physical phones (2026-11-20, see **Device benchmarks**). Parent: #135. Depends on ADR-0010, ADR-0008. Supersedes the issue text’s “ADR-0010” label for this topic (that number is already [Android with Tauri](./0010-android-with-tauri.md)).

## Context

Desktop AI is **sidecar binaries** via `proc.rs` + `externalBin`:

| Feature | Desktop engine | Capability |
| --- | --- | --- |
| Assist | `llama-server` (GGUF) | `assist` |
| Dictation | `whisper-cli` (ggml) | `dictation` |
| Read aloud | `sherpa-onnx-offline-tts` | `readAloud` |
| Command overlay | Needle + Whistle (`cactus` CLI) | `needle` |

Android cannot ship / exec those sidecars the desktop way. Options are in-process native libs (FFI/JNI) or drop the feature. ADR-0008 forbids OS speech engines; that rule must be reaffirmed for mobile rather than silently broken.

Desk research (2026-11-11), without device numbers yet:

| Engine | Android path | Notes |
| --- | --- | --- |
| **llama.cpp** | Official NDK/`arm64-v8a` CMake; Rust: `llama-cpp-2` / `llama-cpp-rs` with `android-shared-stdcxx` | Prefer **in-process** completion API (no HTTP `llama-server` on phone). Stream tokens in-process. Catalog tiers from #73 need a mobile RAM/thermal column later. |
| **whisper.cpp** | Builds on Android, but some stacks deprecate it for ggml skew | Prefer **sherpa-onnx Whisper/ONNX ASR** for Dictation so STT + TTS share one native dependency. |
| **sherpa-onnx** | First-class Android scripts, JNI, prebuilt APKs; TTS + ASR + VAD + diarization | Aligns with ADR-0008’s TTS choice; extend to Dictation on Android. |
| **Needle / Whistle** | Cactus ships `android-arm64` (`libcactus.a` + runner) | Feasible as linked lib later; until then Command overlay → deterministic palette (#117). |

Model storage: reuse `download.rs` into `{app_data_dir}/models/` (already the desktop layout under the override). Wi-Fi-only default and cleanup UI live in #147/#148. Prefer **on-demand download** of engines/models over bloating the base APK; ship `arm64-v8a` first (ADR-0010).

## Device benchmarks (2026-11-20)

Prototype: `tools/android-ai-bench` links llama.cpp (`llama-cpp-2` 0.1.161) and sherpa-onnx (official crate 2.0.2, prebuilt Android libs) **in-process** into one `arm64-v8a` binary; `scripts/android-ai-bench.sh` runs it via `adb shell`. CPU only, 4 threads, Q4_K_M GGUFs, Whisper int8. Full table and raw JSON: [`docs/benchmarks/android-ai-2026-11-20.md`](../benchmarks/android-ai-2026-11-20.md).

| | Nothing A015 (MediaTek MT6878, ~8 GB, Android 16) | Pixel 7 Pro (Tensor GS201, 12 GB, Android 17) |
| --- | --- | --- |
| Qwen3.5 0.8B — gen tok/s · prompt tok/s · peak RAM | **17.3** · 51 · 0.69 GB | **14.1** · 62 · 0.69 GB |
| Qwen3.5 2B | 9.5 · 21 · 1.4 GB | 8.6 · 26 · 1.4 GB |
| Qwen3.5 4B | 4.4 · 7.6 · 2.9 GB, TTFT 13.7 s on 104 tokens | 4.0 · 9 · 2.9 GB, TTFT 11.4 s on 104 tokens |
| Whisper tiny / base / small — RTF | 0.11 / 0.20 / 0.62 | 0.09 / 0.17 / 0.49 |
| Whisper peak RAM | 275 / 399 / 835 MB | 274 / 397 / 836 MB |

APK impact (arm64-v8a, stripped; native libs are stored uncompressed with minSdk 24): llama.cpp **+4.3 MB**, sherpa-onnx + onnxruntime **+26.1 MB**, both **+30.4 MB** (≈ 11.4 MB compressed download). Models are never in the APK.

Findings:

1. **Prompt processing, not generation, limits Assist on phones.** At 21–62 prompt tok/s, a desktop-sized Assist prompt (1–2k tokens of vault context, memory and profile) would wait 20–90 s for the first token.
2. **Generation:** 0.8B is fluent (14–17 tok/s), 2B is readable (9 tok/s), 4B is too slow (4 tok/s) and uses 2.9 GB.
3. **Dictation is comfortably faster than real time.** Even Whisper small decodes 30 s of audio in ≈ 15–19 s, and base in ≈ 5–6 s.
4. The 2022 flagship isn't faster at generation than a 2025 mid-range phone (Tensor G2 big cores vs Dimensity 7300). Tiers should follow RAM and measured speed, not "flagship".
5. Qwen3.5 opens with a `<think>` block in-process (desktop turns it off via `chat_template_kwargs`, which the in-process API doesn't have). Assist must prefill an empty think block.
6. No thermal change in these short runs (battery ±0.5 °C). Sustained-load throttling isn't measured yet.

## Decision

### Per feature (Android v1)

| Feature | Ship in Android v1? | Engine choice | Capability until ready |
| --- | --- | --- | --- |
| **Read aloud** | **Yes** (#147, shipped) | **sherpa-onnx** in-process (same voice catalog as ADR-0008); archives unpacked in Rust | `readAloud: true` |
| **Dictation** | **Yes** (#147, shipped) | **sherpa-onnx** Whisper int8 in-process (tiny / base / small from the `csukuangfj/sherpa-onnx-whisper-*` mirrors, sha256-checked). Default **base**; WAV-only media transcription; timed meeting transcripts not yet | `dictation: true` |
| **Assist** | **Yes, phone tier** (#148, shipped) | **llama.cpp** in-process via `llama-cpp-2` (`src-tauri/src/assist_phone.rs`), no HTTP server. See **Phone tier** | `assist: true` |
| **Command overlay (Needle)** | **Adapted** (#148) | ⌘⇧K / ⌘⇧L open the **command palette** when Needle is unavailable; libcactus Android build optional later | `needle: false` |

### Phone tier for Assist (from the benchmarks)

1. Default model **Qwen3.5 0.8B**; offer **2B** on phones with ≥ 6 GB RAM; hide 4B and larger on Android.
2. **Prompt budget ≈ 512 tokens** (TTFT ≈ 10 s on a mid-range phone with 0.8B): vault context ≈ 800 chars instead of 3000, a trimmed memory/profile, and history fitted to that budget.
3. Context window 2048, max ≈ 256 new tokens; prefill an empty `<think></think>`.
4. Threads: start at 4 and tune per device in #148 (big cores only).
5. GPU (Vulkan/OpenCL) not evaluated; CPU numbers above are the baseline.
6. Lifecycle: when the app goes to the background, generation is cancelled and the model unloaded (`assist_unload`); the partial reply stays with Retry. The model also unloads after 5 idle minutes.
7. Thermal / battery guardrails and "only while charging": #187.

### Policy (ADR-0008 on mobile)

1. **Do not** use Android system STT/TTS (`SpeechRecognizer` / `TextToSpeech`) as a fallback — same privacy rule as desktop (vendor packs may hit the cloud).
2. Missing engine or model → clear UI error / capability hide, never a silent OS path.
3. No cloud inference for these features.

### Packaging

1. Native libs **on-demand or feature-gated** into app-private storage where practical; avoid multi-ABI llama+onnx in the base APK for the first Android release.
2. Primary ABI: **`arm64-v8a`**. Emulator `x86_64` only if a later lap needs it for CI.
3. Battery/thermal: Assist generation should be cancellable; “only while charging” is optional UX later, not a blocker for the ADR.

## Consequences

- Mobile capabilities stay **off** until #147 / #148 wire the engines into the app; each issue turns its own flag on. The UI already hides features via `capabilityUi`.
- #147 implements Dictation + Read aloud on sherpa-onnx (shared native stack, ≈ +26 MB APK).
- #148 implements Assist on the phone tier above (≈ +4 MB APK) and optionally Needle; the palette remains the always-available command surface.
- onnxruntime is most of the APK cost; a size-reduced onnxruntime build is a possible later optimisation.
- Desktop sidecars and ADR-0008 unchanged.
