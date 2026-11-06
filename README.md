# Forget me not(e)

Local-first markdown note app built with Tauri 2 + React.

## Vault layout

```text
vault/
  Welcome.md
  Projects/
    Idea.md
  media/
  .forgetmenote/
    settings.json
```

Notes are plain `.md` files in a folder tree (sidebar expand/collapse; drag a note onto a folder or **Vault root** to move it; **+** / **+/** for note/folder under the selected folder). Images paste/drop into `media/` and embed with relative paths.

Preview can run sandboxed `tmn-script` (canvas) and `tmn-three` (Three.js via CDN) fenced blocks — see the **Script** / **Three** toolbar actions. `[[Wiki links]]` in preview open the matching note when it exists.

Future ideas and deferred work live in [DESIDERATA.md](./DESIDERATA.md).

## GitHub sync

Requires **Git** on your PATH.

1. On GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
2. Homepage URL can be `http://localhost`
3. Enable **Device Flow**
4. Copy the **Client ID** into the app (**Sync** → OAuth Client ID → Save)
5. **Sign in with GitHub**, then set a remote URL or **Create private repo**
6. Click **Sync now** (pull → commit if dirty → push). `.forgetmenote/` is gitignored.
7. Optional: enable **Auto-sync after saves** — after a note is written, idle ~3s then runs the same pull/commit/push (coalesced while typing). Stored per vault in `.forgetmenote/settings.json`.

Tokens and recent vault paths are stored only under `~/.forgetmenote-app/`, never inside the vault. The welcome screen lists recent vaults; use **Switch** in the sidebar to change vaults without going back through welcome.

## Background reminders

Closing the main window **hides to the menu bar / system tray** by default so overdue and due-soon task notifications keep working. Use the tray menu (**Show**, **Check reminders now**, **Quit**) to restore the window or fully exit.

Toggle this under **Sync → Background → Keep running in menu bar when closed** (`runInBackground` in `~/.forgetmenote-app/config.json`). When off, closing the window quits the app as usual.

Enable **Reminders after Quit** in the same Background section to install an OS scheduler that runs the app binary with `--reminders-agent` every 15 minutes:

- **macOS** — LaunchAgent `com.forgetmenote.reminders`
- **Windows** — Task Scheduler task `ForgetMeNoteReminders`
- **Linux** — systemd user timer `forgetmenote-reminders.timer`

It scans recent vaults for overdue / due-soon `@due` tasks and app alarms, then shows system notifications even after a full Quit. Focus timers are not covered. Disable the toggle to unload and remove the scheduler.

## Develop

```bash
npm install
npm run tauri dev
```

**Shortcuts** (Ctrl instead of ⌘ on Windows/Linux): **⌘N** new note, **⌘⇧N** quick capture (vault template), **⌘⇧D** today’s daily note (`Daily/YYYY-MM-DD.md`), **⌘⇧W** this week’s note (`Weekly/YYYY-Www.md`), **⌘S** save, **⌘F** focus filter, **⌘P** quick open, **⌘⇧F** search (`#tag`, `is:task`, `is:event`, `due:soon`, …), **⌘⇧T** task inbox, **⌘K** cheatsheet (outside editor) / link (in editor), **⌘B**/**⌘I**/**⌘⇧8** format, **Due** / **Repeat** / **Event** in Format, **⌘↵** toggle checklist. Missing `[[wiki]]` → Create & open. Paste/drop into focused editor → `media/`. Calendar: ICS Export/Import (simple RRULE ↔ `every:*`); daily/weekly notes. Settings: UI language (12 locales), light paper theme, on-device dictation language (English / Italian / Auto), git author, focus session log. Focus tray countdown + after-Quit complete alert. **Insert → Audio note…** (also Media library → Record) opens a local capture overlay with level meters and spectrogram; saves WAV under `media/` and can run live + final on-device Whisper transcription. Library **Transcribe** works on wav/mp3/ogg/flac. **Insert → Dictate (on-device)…** and audio notes show a **live on-device transcript** (~3s Whisper windows) via the same whisper.cpp sidecar (first use downloads `ggml-base.en` or multilingual `ggml-base` ~142 MB into `~/.forgetmenote-app/models/` per Settings language; audio never leaves the machine). **Insert → System dictation…** uses OS voice typing (macOS Fn×2, Windows Win+H, Linux desktop IME) and follows the OS language.

Before `tauri dev` / `tauri build`, fetch the host whisper sidecar once:

```bash
npm run fetch-whisper
```

**Microphone:** allow **Forget me not(e)** under System Settings → Privacy & Security → Microphone. If you run `tauri dev` from Cursor or Terminal, also enable mic for that host app, then restart. After a denied prompt: `tccutil reset Microphone com.davidecondense.forgetmenote`.

## Build installers

```bash
npm install
npm run tauri build
```

Produces platform bundles under `src-tauri/target/release/bundle/` (macOS `.app`/`.dmg`, Windows NSIS/MSI, Linux `.deb`/AppImage when those toolchains are available). Builds are **unsigned** — Apple notarization and Windows Authenticode are not configured.

**Linux system packages** (Debian/Ubuntu) before building:

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

macOS uses an overlay title bar (`src-tauri/tauri.macos.conf.json`); Windows and Linux use a normal decorated window.

**CI:** push a `v*` tag (or run **Release** via `workflow_dispatch`) to build macOS (arm64 + x64), Windows, and Linux with [`.github/workflows/release.yml`](.github/workflows/release.yml) and attach unsigned artifacts to a draft GitHub Release.
