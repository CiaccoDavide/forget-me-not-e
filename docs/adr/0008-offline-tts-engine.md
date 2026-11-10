# ADR-0008: Offline Read aloud via sherpa-onnx

## Status

Accepted (#85). Parent: #84.

## Context

Read aloud must speak notes fully on-device with **no** OS speech engine (`AVSpeechSynthesizer`, SAPI, speech-dispatcher, webview `speechSynthesis`) and no cloud TTS. The app already ships Whisper and llama.cpp as sidecars; TTS should follow that pattern.

## Decision

1. **Engine:** [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) **v2.0.1** static CPU builds. Sidecar binary: `sherpa-onnx-offline-tts` (fetched by `scripts/fetch-tts-sidecar.sh`, declared in `externalBin`).
2. **Output:** synthesis writes a **WAV file** under `~/.forgetmenote-app/cache/tts/` and returns its path (play via existing `asset:` / `media-src`). PCM-in-memory was rejected — WAV reuses the media pipeline and is easy to cache on disk.
3. **Voices:** catalog in `src-tauri/catalog/tts-voices.json`, installed under `~/.forgetmenote-app/models/tts/<id>/` via the shared downloader (resumable, sha256, cancellable).
   - Default **English:** Piper `vits-piper-en_US-amy-low` (fast).
   - Quality multi-lang: Kokoro `kokoro-int8-multi-lang-v1_1` (en/es/fr/it/pt/ja/zh).
   - Piper for **de / nl / pl / ar / it**.
4. **Never fall back to the OS.** Missing sidecar or voice → error string to the UI.
5. **Warm process:** not used for v1. Piper end-to-end for a ~200-character paragraph is ~0.3 s on Apple Silicon; under the ~300 ms “consider warming” bar for the default English path. Revisit if Kokoro becomes the default.

## Spike numbers (macOS arm64, M-series, 2026-11-10)

| Voice | Threads | Audio | Wall | RTF |
| --- | --- | --- | --- | --- |
| Piper amy-low | 4 | 14.7 s | 0.35 s | **0.024** |
| Kokoro int8 multi-lang | 1 | 11.8 s | 22.1 s | 1.88 |
| Kokoro int8 multi-lang | 4 | 11.8 s | 12.9 s | 1.10 |
| Kokoro int8 multi-lang | 8 | 11.8 s | 12.6 s | 1.07 |
| Piper thorsten-low (de) | 4 | 1.1 s | 0.03 s | 0.029 |

Default English meets **RTF < 1** with large margin. We pass `--num-threads=4` on every synth.

## Licenses / espeak-ng

- sherpa-onnx: Apache-2.0. Kokoro pack: Apache-2.0. Piper voices: typically MIT (per MODEL_CARD).
- **sherpa-onnx ≥ v2.0 ignores `--vits-data-dir` / `--kokoro-data-dir` (espeak-ng).** Piper uses `--vits-lexicon` (shared `lexicon-en-us.txt` from the tts-models release). Bundled `espeak-ng-data` inside voice archives is unused by the CLI we ship; we do not link espeak-ng into the app binary. GPL concern from the parent issue is therefore avoided for the runtime path. Catalog still records each voice’s license.

## Korean gap

No good Kokoro/Piper `ko` voice in the pinned catalog. Settings (later issue) should say Read aloud is unavailable for Korean until a suitable Voice is added. Do not fall back to the OS.

## Consequences

- Release / first-run must run `npm run fetch-tts` (like whisper) before packaging.
- Piper non-English quality may be imperfect with the English grapheme lexicon; improve later with language-specific lexicons or phoneme pre-processing if needed.
- Binary ~28 MB (static offline-tts) plus per-voice downloads (60–150 MB).
