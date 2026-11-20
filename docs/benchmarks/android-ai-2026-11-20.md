# Android on-device AI benchmark (#146)

Engines linked in-process (no sidecars), 4 threads, CPU only, run via `adb shell` by `scripts/android-ai-bench.sh`.

## Assist — llama.cpp

| Device | SoC | RAM | Model | Load | Prompt tok/s | TTFT | Gen tok/s | Peak RSS | Battery °C |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Google Pixel 7 Pro | GS201 | 11 GB | Qwen3.5-0.8B-Q4_K_M.gguf | 0.7 s | 62.2 | 1.67 s (104 tok) | 14.1 | 690.8 MB | 28.2→28.1 |
| Google Pixel 7 Pro | GS201 | 11 GB | Qwen3.5-2B-Q4_K_M.gguf | 1.0 s | 25.6 | 4.07 s (104 tok) | 8.6 | 1403.8 MB | 27.9→27.9 |
| Google Pixel 7 Pro | GS201 | 11 GB | Qwen3.5-4B-Q4_K_M.gguf | 1.8 s | 9.1 | 11.43 s (104 tok) | 4.0 | 2877.2 MB | 27.9→28.4 |
| Nothing A015 | MT6878 | 7 GB | Qwen3.5-0.8B-Q4_K_M.gguf | 0.8 s | 51.3 | 2.03 s (104 tok) | 17.3 | 690.5 MB | 25→25 |
| Nothing A015 | MT6878 | 7 GB | Qwen3.5-2B-Q4_K_M.gguf | 0.9 s | 20.8 | 5.00 s (104 tok) | 9.5 | 1403.7 MB | 26→26 |
| Nothing A015 | MT6878 | 7 GB | Qwen3.5-4B-Q4_K_M.gguf | 2.1 s | 7.6 | 13.66 s (104 tok) | 4.4 | 2873.8 MB | 27→27 |

## Dictation — sherpa-onnx Whisper (int8)

| Device | SoC | Model | Load | Audio | Decode | RTF | Peak RSS | Text |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Nothing A015 | MT6878 | whisper-tiny | 0.7 s | 6.63 s | 0.72 s | 0.109 | 275.1 MB | After early nightfall, the yellow lamps would light up here  |
| Nothing A015 | MT6878 | whisper-base | 1.1 s | 6.63 s | 1.31 s | 0.198 | 398.9 MB | After early nightfall, the yellow lamps would light up here  |
| Nothing A015 | MT6878 | whisper-small | 2.7 s | 6.63 s | 4.14 s | 0.624 | 835.1 MB | After early nightfall the yellow lamps would light up here a |
| Google Pixel 7 Pro | GS201 | whisper-tiny | 0.6 s | 6.63 s | 0.58 s | 0.087 | 274.2 MB | After early nightfall, the yellow lamps would light up here  |
| Google Pixel 7 Pro | GS201 | whisper-base | 0.9 s | 6.63 s | 1.11 s | 0.168 | 397.3 MB | After early nightfall, the yellow lamps would light up here  |
| Google Pixel 7 Pro | GS201 | whisper-small | 2.0 s | 6.63 s | 3.24 s | 0.489 | 835.5 MB | After early nightfall the yellow lamps would light up here a |

## APK size impact (arm64-v8a)

| Engine | In APK (uncompressed .so, minSdk 24) | Compressed (≈ download) |
| --- | --- | --- |
| llama.cpp (CPU, static) | 4.3 MB | 1.7 MB |
| sherpa-onnx + onnxruntime | 26.1 MB | 9.7 MB |
| **Both** | **30.4 MB** | **11.4 MB** |
