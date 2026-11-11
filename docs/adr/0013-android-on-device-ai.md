# ADR-0013: On-device AI engines on Android

## Status

Accepted for **direction** (#146 first lap). Device prototypes and tokens/s benchmarks are a later lap (need a physical phone / NDK-linked throwaway). Parent: #135. Depends on ADR-0010, ADR-0008. Supersedes the issue text’s “ADR-0010” label for this topic (that number is already [Android with Tauri](./0010-android-with-tauri.md)).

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

## Decision

### Per feature (Android v1)

| Feature | Ship in Android v1? | Engine choice | Capability until ready |
| --- | --- | --- | --- |
| **Read aloud** | **Later** (#147) | Keep **sherpa-onnx** in-process (same voice catalog as ADR-0008) | `readAloud: false` |
| **Dictation** | **Later** (#147) | Prefer **sherpa-onnx ASR** (Whisper/SenseVoice ONNX), not a second whisper.cpp sidecar | `dictation: false` |
| **Assist** | **Later** (#148) | **llama.cpp** in-process via Rust bindings; no HTTP server | `assist: false` |
| **Command overlay (Needle)** | **Later / adapted** (#148) | Try **libcactus** Android build; **v1 fallback** = command palette only (`needle: false`) | `needle: false` |

### Policy (ADR-0008 on mobile)

1. **Do not** use Android system STT/TTS (`SpeechRecognizer` / `TextToSpeech`) as a fallback — same privacy rule as desktop (vendor packs may hit the cloud).
2. Missing engine or model → clear UI error / capability hide, never a silent OS path.
3. No cloud inference for these features.

### Packaging

1. Native libs **on-demand or feature-gated** into app-private storage where practical; avoid multi-ABI llama+onnx in the base APK for the first Android release.
2. Primary ABI: **`arm64-v8a`**. Emulator `x86_64` only if a later lap needs it for CI.
3. Battery/thermal: Assist generation should be cancellable; “only while charging” is optional UX later, not a blocker for the ADR.

## Consequences

- Mobile capabilities stay **off** until #147 / #148 land engines; UI already hides via `capabilityUi`.
- #147 implements Dictation + Read aloud on sherpa-onnx (shared native stack).
- #148 implements Assist (llama.cpp in-process) and optionally Needle; palette remains the always-available command surface.
- Device prototype + benchmark table (2 phones, tokens/s, RTF, APK delta) remain open on #146 before calling the research issue fully done.
- Desktop sidecars and ADR-0008 unchanged.
