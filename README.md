<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Forget me not(e) icon" width="96" height="96" />
</p>

<h1 align="center">Forget me not(e)</h1>

<p align="center">
  <strong>Local-first</strong> markdown notes for macOS, Windows, and Linux — vault on disk, optional GitHub sync, on-device voice &amp; Assist.
</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.15.0-7c9cff?style=flat-square" />
  <img alt="local-first" src="https://img.shields.io/badge/local--first-2ecc71?style=flat-square" />
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-ffc131?style=flat-square" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square" />
  <img alt="license" src="https://img.shields.io/badge/license-see_repo-9b59b6?style=flat-square" />
</p>

<p align="center">
  <a href="./CHANGELOG.md">Changelog</a>
  ·
  <a href="./DESIDERATA.md">Desiderata</a>
</p>

<p align="center">
  <img src="docs/images/showcase.gif" alt="Forget me not(e): writing a note with a due date, the calendar, a running pomodoro, and the news reader" width="880" />
</p>

---

## At a glance

| | |
| :--- | :--- |
| <img src="https://img.shields.io/badge/Vault-1abc9c?style=flat-square" alt="Vault" /> | Plain `.md` tree, folders, soft trash, templates, wiki links, tags |
| <img src="https://img.shields.io/badge/Time-e67e22?style=flat-square" alt="Time" /> | `@due` / `@event`, calendar, daily & weekly notes, ICS, reminders after Quit |
| <img src="https://img.shields.io/badge/Focus-e74c3c?style=flat-square" alt="Focus" /> | Multi-timer pomodoro / countdown / stopwatch, tray + alarms |
| <img src="https://img.shields.io/badge/Voice-9b59b6?style=flat-square" alt="Voice" /> | Whisper dictation, Needle NL commands (`⌘⇧K`), hold-to-talk |
| <img src="https://img.shields.io/badge/Assist-3498db?style=flat-square" alt="Assist" /> | On-device chat (`⌘⇧A`), summarize / grammar, optional web snippets |
| <img src="https://img.shields.io/badge/Sync-34495e?style=flat-square" alt="Sync" /> | GitHub Device Flow; optional auto-sync; data under `~/.forgetmenote-app/` |

```diff
+ Local markdown is the source of truth
+ Speech & Assist run on-device (no cloud STT / LLM required)
- Cloud calendars / SaaS collaboration are out of core
```

## Vault layout

```text
vault/
  Welcome.md
  Projects/
    Idea.md
  Daily/
  Weekly/
  media/
  .forgetmenote/
    settings.json
```

Notes are plain `.md` files. Sidebar expand/collapse; drag a note onto a folder or **Vault root** to move it; **+** / **+/** for note/folder. Images paste/drop into `media/` with relative embeds.

Preview can run sandboxed `tmn-script` / `tmn-three` fences and `tmn-canvas` boards. `[[Wiki links]]` open (or create) notes from preview.

## GitHub sync

Requires **Git** on your `PATH`.

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
2. Homepage URL can be `http://localhost`
3. Enable **Device Flow**
4. Paste the **Client ID** in-app (**Sync** → OAuth Client ID → Save)
5. **Sign in with GitHub**, set a remote or **Create private repo**
6. **Sync now** (pull → commit if dirty → push). `.forgetmenote/` is gitignored.
7. Optional: **Auto-sync after saves** (~3s idle coalesce) — per vault in `.forgetmenote/settings.json`

Tokens and recent vault paths live only under `~/.forgetmenote-app/`, never inside the vault.

## Background reminders

Closing the main window **hides to the tray** by default so due-task scans continue. Tray: **Show**, **Quick capture**, **Check reminders now**, **Quit**.

**Settings → Background → Keep running in menu bar when closed** (`runInBackground` in `~/.forgetmenote-app/config.json`).

**Global quick capture:** `⌘⇧N` / `Ctrl+Shift+N` works while the app is running, including when hidden to tray (same as tray **Quick capture**). On macOS, grant **Accessibility** for Forget me not(e) if the shortcut does not fire.

**Reminders after Quit** installs an OS scheduler (`--reminders-agent` every 15 minutes):

- **macOS** — LaunchAgent `com.forgetmenote.reminders`
- **Windows** — Task Scheduler `ForgetMeNoteReminders`
- **Linux** — systemd user timer `forgetmenote-reminders.timer`

## Develop

```bash
npm install
npm run fetch-whisper   # host whisper-cli sidecar (once)
npm run fetch-tts       # host sherpa-onnx-offline-tts sidecar (once; Read aloud)
npm run tauri dev
```

Optional Assist / Needle runtimes (downloaded from Settings on first use, or):

```bash
npm run fetch-cactus    # Needle 3 + Whistle
npm run fetch-assist    # cactus-engine chat model
npm run fetch-llama     # llama-server (Assist engine; needs git + cmake)
```

### Shortcuts

| Keys | Action |
| :---: | :--- |
| `⌘N` | New note |
| `⌘⇧N` | Quick capture (global; works from tray) |
| `⌘⇧D` / `⌘⇧W` | Daily / weekly note |
| `⌘S` | Save |
| `⌘P` / `⌘⇧F` / `⌘⇧T` | Quick open / search / task inbox |
| `⌘⇧K` / `⌘⇧A` | Needle commands / Assist rail |
| `⌘L` / `⌘⇧L` | Hold dictate / hold command |
| `⌘K` | Cheatsheet (outside editor) / link (in editor) |
| `⌘B` `⌘I` `⌘⇧8` | Bold / italic / list |
| `⌘↵` | Toggle checklist |

Use **Ctrl** instead of **⌘** on Windows/Linux. Full list: in-app **⌘K** (outside the editor) or the status-bar shortcuts tip.

**Microphone:** allow **Forget me not(e)** (and the host terminal/Cursor when using `tauri dev`) under System Settings → Privacy & Security → Microphone. Reset: `tccutil reset Microphone com.davidecondense.forgetmenote`.

## Build installers

```bash
npm install
npm run tauri build
```

Bundles land in `src-tauri/target/release/bundle/` (`.app`/`.dmg`, NSIS/MSI, `.deb`/AppImage). Builds are **unsigned**.

**Linux (Debian/Ubuntu) deps:**

```bash
sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

**CI:** push a `v*` tag (or run **Release** via `workflow_dispatch`) — see [`.github/workflows/release.yml`](.github/workflows/release.yml).

## Versioning

App version lives in `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` (keep them in sync). See **[CHANGELOG.md](./CHANGELOG.md)**. Future ideas: **[DESIDERATA.md](./DESIDERATA.md)**.

## For contributors / agents

Start at **[AGENTS.md](./AGENTS.md)** (read order, ship ritual, glossary / ADRs). Backlog and feature briefs live in **[GitHub Issues](https://github.com/CiaccoDavide/forget-me-not-e/issues)**.
