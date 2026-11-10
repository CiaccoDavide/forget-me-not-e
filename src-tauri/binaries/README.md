# whisper-cli sidecars

Tauri expects a host-triple-suffixed binary here, e.g.:

- `whisper-cli-aarch64-apple-darwin`
- `whisper-cli-x86_64-apple-darwin`
- `whisper-cli-x86_64-unknown-linux-gnu`
- `whisper-cli-x86_64-pc-windows-msvc.exe`

Fetch (or build) for the current host:

```bash
./scripts/fetch-whisper-sidecar.sh
```

Release CI runs the same script before `tauri-action`. Binaries are gitignored; without one, on-device dictation reports “sidecar missing” and System dictation still works.

# llama-server sidecar (Assist engine, #72)

Built from source (needs git + cmake; Metal on macOS) by:

```bash
./scripts/fetch-llama-sidecar.sh   # → binaries/llama-server-<target-triple>
```

Dev builds find it here automatically. Release builds bundle it via `src-tauri/tauri.release.conf.json` (`--config`), so plain `cargo`/`npm run ci` builds don't require it.
