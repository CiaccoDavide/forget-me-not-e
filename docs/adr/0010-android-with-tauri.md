# ADR-0010: Android with Tauri 2

## Status

Accepted (#136). Parent tracking: #135. (Issue text said ADR-0009; that number is already [weather map sources](./0009-weather-map-sources.md).)

## Context

Forget me not(e) is a Tauri 2 + React desktop app. Shipping Android without a second UI stack means reusing the WebView frontend and most of the Rust vault core. `Cargo.toml` already excluded a few desktop plugins on mobile; nothing else was gated and no Android project existed.

Alternatives considered (see #135): Capacitor/PWA (loses the Rust vault core), React Native / Flutter / Kotlin (full UI rewrite), Tauri 2 Android (one codebase; platform work listed in child issues).

## Decision

1. **Go** with Tauri 2 for Android. Spike proved `aarch64-linux-android` (and `x86_64-linux-android`) compile, `tauri android init` produces `src-tauri/gen/android/`, and a debug APK builds from this repo.
2. **Min SDK 24** (Android 7.0) — Tauri’s documented floor; set in `tauri.android.conf.json` / Gradle `minSdk`.
3. **ABIs:** ship `aarch64` (devices) and `x86_64` (emulator) for now; `armv7` / `i686` deferred until release packaging (#150).
4. **Commit `src-tauri/gen/android/`** (Tauri’s generated Android Studio project). Build outputs, `.gradle`, and `jniLibs/` stay gitignored.
5. **Desktop-only code is `cfg`-gated**, not deleted. Mobile invoke handlers that cannot work yet return the typed error `"not available on this platform"` (`src-tauri/src/platform.rs`) so the UI can react without missing commands.
6. **App data** on mobile uses Tauri’s `app.path().app_data_dir()` (injected at setup into `github::set_app_data_dir_override`). Desktop keeps `~/.forgetmenote-app/`.
7. **Sidecar engines** (Whisper, sherpa-onnx TTS, llama-server, Needle) and Sync’s process `git` are out of scope for the spike — later issues #142 / #146–#148. `externalBin` is cleared on Android via `tauri.android.conf.json`.

### Gated on Android / iOS (spike)

| Area | Gate |
| --- | --- |
| `tray-icon` / tray setup | Desktop-only Tauri feature + no-op tray helpers |
| `tauri-plugin-single-instance`, `deep-link`, `global-shortcut` | Desktop-only deps; not registered on mobile |
| `notify` vault watcher | Stub `watch()` (real watching in #138) |
| `arboard` clipboard | Desktop-only dep; clip/quick-capture without snippet returns unavailable |
| File / folder pick dialogs (`userfiles`) | Return unavailable (Android pickers in #145) |
| OS reminder schedulers | Already desktop-OS-only; unchanged |
| Sidecar AI / Dictation / Read aloud / Needle | Binaries not bundled; runtime fails closed until #146–#148 |

### Spike measurements (2026-11-11)

Host: Apple Silicon Mac, NDK 26.1.10909125, JDK 21 (Android Studio JBR). Emulator: AVD `audioseq-test` (API 35 / Android 15, `arm64-v8a`). System WebView `124.0.6367.219`.

| Metric | Value |
| --- | --- |
| Debug APK (`android build --debug --target aarch64 --apk`) | ≈ 242 MB (`app-universal-debug.apk`) |
| Cold start (`adb shell am start -W …MainActivity`) | 1.4–2.4 s TotalTime |
| Rust `dev` compile `aarch64-linux-android` | ≈ 1 s cached / ≈ 54 s cold link |
| Min SDK | 24 |

A markdown note written under the app’s `files/vaults/…` tree survived force-stop + relaunch and is a normal `.md` file (copy out with `adb shell run-as … cat`). Folder-picker create-vault UI is gated until #138 / #145; the spike seeded the vault path under app private storage.

## Consequences

- Desktop `npm run ci` must stay green; Android is an additive target.
- Vault markdown written on Android must remain a normal folder the desktop app can open (ADR-0001).
- Follow-on work is the ordered child issues under #135 (capability layer, storage, shell, sync, AI, release).
