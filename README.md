# Take me note

Local-first markdown note app built with Tauri 2 + React.

## Vault layout

```text
vault/
  Welcome.md
  media/
  .takemenote/
    settings.json
```

Notes are plain `.md` files. Images paste/drop into `media/` and embed with relative paths. The folder is ready to become a git remote later.

Preview can run sandboxed `tmn-script` (canvas) and `tmn-three` (Three.js via CDN) fenced blocks — see the **Script** / **Three** toolbar actions.

Future ideas and deferred work live in [DESIDERATA.md](./DESIDERATA.md).

## GitHub sync

Requires **Git** on your PATH.

1. On GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**
2. Homepage URL can be `http://localhost`
3. Enable **Device Flow**
4. Copy the **Client ID** into the app (**Sync** → OAuth Client ID → Save)
5. **Sign in with GitHub**, then set a remote URL or **Create private repo**
6. Click **Sync now** (pull → commit if dirty → push). `.takemenote/` is gitignored.
7. Optional: enable **Auto-sync after saves** — after a note is written, idle ~3s then runs the same pull/commit/push (coalesced while typing). Stored per vault in `.takemenote/settings.json`.

Tokens are stored only under `~/.takemenote-app/`, never inside the vault.

## Background reminders

Closing the main window **hides to the menu bar / system tray** by default so overdue and due-soon task notifications keep working. Use the tray menu (**Show**, **Check reminders now**, **Quit**) to restore the window or fully exit.

Toggle this under **Sync → Background → Keep running in menu bar when closed** (`runInBackground` in `~/.takemenote-app/config.json`). When off, closing the window quits the app as usual. Fully quitting stops reminders; there is no separate background agent yet.

## Develop

```bash
npm install
npm run tauri dev
```

**Shortcuts** (Ctrl instead of ⌘ on Windows/Linux): **⌘P** quick open note, **⌘⇧F** search note bodies.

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