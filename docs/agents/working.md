# Working in this repo

Operational guide for agents. Vocabulary: [GLOSSARY.md](../../GLOSSARY.md). Decisions: [docs/adr/](../adr/).

## Module map

| Area | Where |
| --- | --- |
| Shell / modes | [`src/app/Workspace.tsx`](../../src/app/Workspace.tsx) — `mainMode` ternary, More menu, sidebar, Sync/Settings/Review/… |
| Perspectives | [`src/app/spaces.ts`](../../src/app/spaces.ts), [`src/vault/types.ts`](../../src/vault/types.ts) `PerspectiveMainMode` |
| Preview pipeline | [`src/editor/MarkdownPreview.tsx`](../../src/editor/MarkdownPreview.tsx) — see ADR-0002 |
| Editor / Insert | [`src/editor/NoteEditor.tsx`](../../src/editor/NoteEditor.tsx) |
| HTML export | [`src/editor/exportNote.ts`](../../src/editor/exportNote.ts) |
| Search / `tmn-query` | [`src/search/`](../../src/search/) |
| Flashcards / Review | [`src/cards/`](../../src/cards/) |
| Obsidian/Logseq import | [`src/import/`](../../src/import/) |
| Sync / conflicts | [`src/sync/`](../../src/sync/), Rust [`src-tauri/src/github/`](../../src-tauri/src/github/) |
| Vault FS / meta | [`src-tauri/src/vault/`](../../src-tauri/src/vault/), TS [`src/vault/api.ts`](../../src/vault/api.ts) |
| Needle commands | [`src/commands/`](../../src/commands/) |
| Assist models | [`src-tauri/catalog/llama-models.json`](../../src-tauri/catalog/llama-models.json) (data: file, size, sha256, RAM, license), engine [`src-tauri/src/llama_server.rs`](../../src-tauri/src/llama_server.rs) |
| Read aloud / Voices | Catalog [`src-tauri/catalog/tts-voices.json`](../../src-tauri/catalog/tts-voices.json), engine [`src-tauri/src/tts.rs`](../../src-tauri/src/tts.rs), sidecar `scripts/fetch-tts-sidecar.sh` (ADR-0008) |
| i18n | [`locales/*.json`](../../locales/) (12 files) |
| Backlog | [GitHub Issues](https://github.com/CiaccoDavide/forget-me-not-e/issues) (ADR-0006); [`DESIDERATA.md`](../../DESIDERATA.md) for vision |

## Ship ritual

Per issue, follow the `issue-loop` skill (`.claude/skills/issue-loop/SKILL.md`): plan → fix → `[Unreleased]` CHANGELOG line → commit on `main` with `Fixes #n` → push → issue closed. Add new UI keys to **all** `locales/*.json` (`npm test` checks parity). Start a CHANGELOG entry with `Android:`, `iOS:`, `Desktop:`, `macOS:`, `Windows:` or `Linux:` when it only applies there: What's new hides entries for other platforms (`entryAppliesTo` in `src/app/changelog.ts`). No force-push to `main`; no secrets.

Per release (only when asked): bump the **same** version in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (`name = "forget-me-note"`); rename `[Unreleased]` to `## [X.Y.Z] — <date>`; tick shipped DESIDERATA items. See ADR-0006.

## README showcase GIF

`npm run showcase` regenerates [`docs/images/showcase.gif`](../images/showcase.gif). It runs the real UI in headless Chrome against a fake Tauri backend and an in-memory demo vault ([`scripts/showcase/mock.ts`](../../scripts/showcase/mock.ts)), so no real vault is touched; [`record.mjs`](../../scripts/showcase/record.mjs) scripts the tour (cursor, typing, mode switches), grabs frames over CDP and encodes with ffmpeg. Needs Google Chrome (override with `CHROME=`) and ffmpeg. A new screen in the tour may need extra commands in the mock: unknown ones log `[showcase] unmocked <cmd>` in the console and return `null`.

## Layout primitives (#128)

- Spacing tokens: `--space-1` … `--space-6` in [`src/ui/tokens.css`](../../src/ui/tokens.css).
- Primitives: [`Stack`](../../src/ui/Stack.tsx), [`Row`](../../src/ui/Row.tsx) (`gap` → `--space-N`), [`Card`](../../src/ui/Card.tsx). Shared chrome classes `tmn-card` / `tmn-help` / `tmn-section-title` / `tmn-form-row` / … in [`layout.css`](../../src/ui/layout.css). Do not reuse `sync-*` / `insight-*` outside those feature trees (#172).
- Prefer classes / primitives over static `style={{ … }}`. Inline style only for runtime-computed values (positions, sizes from state).
- CI ratchet: `node scripts/check-inline-styles.mjs` (wired in `npm run ci`) fails if `style={{` count in `src/**/*.tsx` grows past the baseline (27 after #171) — lower the constant when more static styles move to `tmn-*` utilities in [`layout.css`](../../src/ui/layout.css) or co-located CSS.
- **Phone panes (#207).** Rules live in [`src/ui/panels/phone.css`](../../src/ui/panels/phone.css) under `html[data-form-factor="phone"]`; keep new modes inside them:
  - **Header:** every mode starts with `.editor-toolbar` → `.editor-toolbar-left` (title, counts) + `.editor-toolbar-right` (actions). On phones the actions wrap to a second row when they don't fit beside a 7rem title area, so titles never collapse. Keep one or two actions visible and put the rest in a ⋯ `ToolbarMenu` gated on `useFormFactor() === "phone"` (examples: Calendar, Morning brief, the note editor; menus take an optional item `group` for headings). Panes whose title row is dense force two rows in their own CSS (Calendar, Library).
  - **Targets:** header buttons are 44 px tall (icon buttons 44 × 44, segmented options 40 wide), as are bottom-nav tabs and Notes list rows. Grow a hit area with a transparent `::after` anchored to the edge the control sits against, never centred, or it widens its scroller.
  - **Shrinking:** form-row and grid children inside panes get `min-width: 0`. Paired fields use `.settings-flex-1` and stack.
  - **Copy:** no keyboard shortcuts on screen without a physical keyboard (`useCapability("physicalKeyboard")`; `ShortcutTip` hides itself; strip "(⌘…)" hints from phone menu labels). Platform-specific wording uses `…Mobile` / `…Phone` keys.
  - **Check:** `npm run audit:android-ui` (see Android below) fails on overflow, stray horizontal scrollers, stub titles and header/nav targets under 44 px.
- Panel CSS next to the component when possible (pattern: [`brief.css`](../../src/app/brief.css), [`weather.css`](../../src/weather/weather.css), `board.css`). Shared/legacy panel rules extracted under [`src/ui/panels/`](../../src/ui/panels/) and pulled in via `@import` from [`shell.css`](../../src/ui/shell.css) (app frame only, ~≤1.2k lines). Prefer co-located files for new panels.

## How to add a Morning brief section (#126)

1. Append the id to `BRIEF_SECTION_IDS` in [`src/app/briefSections.ts`](../../src/app/briefSections.ts) (and a `sectionTitle` / render branch in `MorningBrief.tsx`).  
2. New ids default to **visible at the end** of existing user layouts via `resolveBriefLayout`.  
3. Put speakable content in `briefToSpeakableMarkdown` if Read aloud should cover it.  
4. Add i18n under `brief.*` (or the section’s own namespace) in all 12 locales.

## How to add a fence

1. Parse/split helpers (mirror `src/search/tmnQuery.ts` or `src/cards/parse.ts`).  
2. Wire into `MarkdownPreview` at the correct pipeline step (ADR-0002).  
3. Optional: expand for HTML export in `exportNote.ts`.  
4. Optional: Insert stub in `NoteEditor` + `cardFenceStub`-style helper.  
5. i18n + selftest if logic is non-trivial.  
6. Document the term in `GLOSSARY.md` if it’s a new product noun.

## How to add a dialog

Use `src/ui/Modal.tsx` (overlay, `role="dialog"`, accessible name, focus trap, Escape/backdrop close). Render nested `useDialog()` confirms outside its children. Older dialogs still hand-roll the same pattern; move them over when you touch them.

## How to add a `mainMode` panel

1. Add the mode string to `MainMode` in `Workspace.tsx` **and** `PerspectiveMainMode` in `src/vault/types.ts`.  
2. Append to `MAIN_MODES` in `src/app/spaces.ts`.  
3. Add one row to `MODE_NAV_RAIL` (or `MODE_NAV_SETTINGS`) in `src/app/modeNav.ts` — icon, `labelKey`, optional badge — so the collapsed **icon rail** can pin it (#152 / #127). Users choose which modes appear via right-click Pin on the rail (`pinnedModes` in app config).  
4. Render a branch in the Workspace `mainMode === …` chain (`onClose` → `setMainMode("note")`).  
5. Expose via More menu and/or Needle `CommandHandlers` + `COMMAND_TOOLS` in `src/commands/tools.ts`.

## How to add a Relax game

1. Create `src/relax/games/<id>/` with a pure engine module + `*.selftest.ts`, and a component whose default export takes `GameProps` (`src/relax/registry.ts`): `paused`, `fresh` (round started by Restart), `stats` (with whatever the game saved in `progress`: an in-progress board, settings, per-level bests), `saveProgress`, `reportResult` (clears `progress`, so save again afterwards what must survive), `setStatus`, `celebrate` (plays the shared win moment over the stage; call it when a puzzle is solved, not when a run merely ends).
2. Add one entry to `RELAX_GAMES` with a dynamic `load: () => import("./games/<id>/…")` so the game stays out of the startup bundle. Set `bestKind: "time"` when the reported score is seconds; the hub and the game frame show best and streak from it. For a daily challenge, seed from `dailySeed(day, "<id>:<variant>")` in `src/relax/daily.ts`; particles come from `src/relax/particles.ts`, and the optional liquid background from `src/relax/fluid.ts`.
3. Strings under `relax.games.<id>.*` (title, blurb, howTo) in all 12 locales; `registry.selftest.ts` checks `en.json`.
4. Rules: offline, keyboard-playable, theme tokens only, never colour-only, respect `prefers-reduced-motion`, pause when `paused` is true. Original names, visuals and data — no copies of a specific commercial game.

## Crash logs and symbols (#91 / ADR-0007)

- Panic hook writes `~/.forgetmenote-app/logs/crash-<unix>.log` (keeps 10) and a pending notice shown on next launch.
- Long-running commands use `crash::catch_panic` so a Rust panic returns `Err("internal error: …")` instead of quitting.
- Release profile: `panic = "unwind"`, `split-debuginfo = "packed"`, `strip = true`. Archive the packed debug info / `.dSYM` next to each release binary.
- Symbolicate a macOS `.ips` / sample address against archived debug info:
  ```bash
  atos -o "Forget me not(e).app.dSYM/Contents/Resources/DWARF/forget-me-note" -arch arm64 0x<address>
  ```
  Dev-only command `debug_trigger_panic` (debug builds) exercises the hook + `catch_panic` path.

## Android (Tauri 2) — #136 / ADR-0010

Prerequisites (see [Tauri mobile prerequisites](https://v2.tauri.app/start/prerequisites/)): Android Studio; SDK Platform + Platform-Tools + Build-Tools + NDK (Side by side) + cmdline-tools; Rust targets `aarch64-linux-android` `armv7-linux-androideabi` `i686-linux-android` `x86_64-linux-android`.

```bash
# First time only (already done in-repo): npm run tauri -- android init --ci
# `android:*` / `release:android` scripts load ANDROID_HOME + NDK and add
# `$TARGET-ranlib` wrappers (vendored OpenSSL needs them; modern NDKs omit them).
# They also sync launcher icons from `src-tauri/icons/android/` → `gen/android/…/res`
# (`scripts/sync-android-icons.sh`) so APKs use the forget-me-not icon, not stock Tauri.
npm run android:dev          # emulator or USB device; hot-reload frontend via devUrl
npm run android:apk          # debug APK (aarch64) + open its folder
npm run android:build        # tauri android build (same NDK env)
# APK: src-tauri/gen/android/app/build/outputs/apk/…/debug/*.apk
# Flags: npm run android:apk -- --universal | --no-open
```

Desktop `npm run ci` is unchanged. Folder pickers / tray / global hotkeys / sidecars return `"not available on this platform"` on Android until later issues. Vault files under the app sandbox are normal markdown (ADR-0001).

Spike host numbers (2026-11-11, Apple Silicon, AVD `audioseq-test` API 35 / Android 15, WebView 124.0.6367.219, NDK 26.1, minSdk 24): debug APK ≈ **242 MB**; cold start (`am start -W`) ≈ **1.4–2.4 s**; Rust `dev` link for `aarch64-linux-android` ≈ **1–54 s** depending on cache.

Vault storage (ADR-0011): on Android, VaultGate creates named vaults under `{app_data_dir}/Vaults/`. Uninstall deletes them. Zip import/export and “all files access” are not in this lap.

Phone shell (#139): `formFactor` from `platform.ts` (`phone` &lt; 600px, with coarse-pointer heuristic); `html[data-form-factor="phone"]` drives single-pane stack + `MobileBottomNav`. Safe areas via `--safe-*`: the Android WebView reports `env(safe-area-inset-*)` as 0, so `MainActivity.onWebViewCreate` measures `WindowInsets` and feeds them through the `FmnAndroid` JS bridge (`src/app/androidBridge.ts`), which also sets status/nav bar icon colours from the app theme (#189). Modals/palettes are bottom sheets on phone; Android hardware/gesture back via `onBackButtonPress` (`phoneBack.ts`) pops overlays → note/mode stack (flush) → exit.

Touch editor (#140): `MobileFormatBar` when `formFactor === "phone"` and not `physicalKeyboard` (undo/redo, lists, heading, marks, wiki/tag/code, native due/event date pickers, slash, hide keyboard); `--keyboard-inset` from `visualViewport`. Preview checkbox/wiki hit areas enlarged on phone.

Touch gestures (#141): `useLongPress` on the note tree; `ContextMenu` as a bottom sheet on phone; `FolderPickDialog` for Move to…; HTML5 drag only on desktop (Board cards use Move to column; Calendar tap creates/opens blocks so scroll stays free); hover-only CSS gated with `@media (hover: none)`.

Sync backends (#142 / ADR-0012): `src-tauri/src/sync/` — `CliGit` on desktop, `LibGit` (`git2` + vendored libgit2) on Android. Commands use `default_backend()`; mobile `gitSync` capability is on.

Scheduled notifications (#143): mobile `scheduledNotifications` + no `backgroundAgent` → `rescheduleDueTaskNotifications` schedules tasks / events / alarms (`Schedule.at`, channels `fmn-*`); Focus phase-end via `scheduleFocusPhaseEnd`. Boot re-register and exact-alarm policy still device/OEM. Desktop keeps the in-app poll loop.

Capture (#144): `tauri-plugin-deep-link` on Android (`forgetmenote` scheme); disk queue `{app_data_dir}/capture-queue.jsonl`; `shareTarget` gates phone Quick capture; `ACTION_SEND` / `SEND_MULTIPLE` intent filters + MainActivity → deep-link enqueue; launcher shortcuts; mic/camera permissions in the manifest.

On-device speech (#147 / ADR-0013): `src-tauri/src/sherpa_android.rs` runs sherpa-onnx in-process behind the desktop command names (`whisper_*`, `transcribe_dictation`, `tts_*`), so TS doesn't branch. The `sherpa-onnx` build script copies its `.so` files into `gen/android/app/src/main/jniLibs/` (gitignored; Gradle excludes the unused JNI/C++ wrappers). Phone format bar mic: hold to talk, tap to toggle (`src/editor/pushToTalk.ts`). Assist (#148): `src-tauri/src/assist_phone.rs` runs llama.cpp in-process on the phone tier (≤ 2B, ~512-token prompt, think block prefilled), behind `assist_complete`; TS budgets in `src/assist/phoneAssist.ts`; backgrounding cancels + `assist_unload`. Without Needle, ⌘⇧K / ⌘⇧L open the command palette (`src/commands/commandSurface.ts`). Re-benchmark engines with `scripts/android-ai-bench.sh`. Read aloud as a media app (#185): `src/tts/androidMedia.ts` mirrors the player into `FmnAndroid.mediaStart/mediaState/mediaStop`. `ReadAloudController` (in `ReadAloudMedia.kt`) takes audio focus (loss pauses, never auto-resumes) and pauses on `ACTION_AUDIO_BECOMING_NOISY`. `ReadAloudService.kt` is a `mediaPlayback` foreground service with a `MediaSession` notification, so playback continues with the screen off. Notification buttons and media keys come back as `window.__fmnMedia(cmd)`. Model downloads (#186): every download wrapper (voice, Dictation, Assist, Hugging Face GGUF, semantic index) calls `guardModelDownload()` (`src/app/downloadGuard.ts`) first. On a phone with "Download models on Wi-Fi only" (app config `modelsWifiOnly`, default on) and a metered network (`FmnAndroid.isMeteredNetwork()`), it asks through the workspace dialog. Phone RAM comes from `/proc/meminfo`, rounded up to the marketed size (`phone_ram_gb`); Assist offers 2B only at ≥ 6 GB and Whisper small only at ≥ 4 GB. Assist guardrails (#187): `FmnAndroid.powerState()` reports battery level, plugged-in state and PowerManager thermal status. `AssistPanel` checks it when a phone reply starts and every 3 s while it runs, and stops via `assistCancel` at thermal ≥ SEVERE or battery ≤ 15 % unplugged (`src/assist/powerGuard.ts`); the partial reply stays with Retry. Recipes flagged `heavy` (Weekly review) ask first on battery when "Run long recipes only while charging" (app config `heavyRecipesChargingOnly`) is on. Simulate with `adb shell dumpsys battery unplug; dumpsys battery set level 10` and `cmd thermalservice override-status 3`.

External files (#145): `userfiles` allow-list stores path **or** content URI tokens; mobile save/open dialogs enabled (folder picker still off). Vault zip export/import; ICS/OPML via Save picker; mobile backups default to app-private `Backups/`.

On-device AI (ADR-0013 / #146): Android keeps `assist` / `dictation` / `readAloud` / `needle` false until in-process engines land. Direction: sherpa-onnx for TTS+STT (#147), llama.cpp in-process for Assist (#148), Needle optional with palette fallback. No OS speech fallback (ADR-0008).

Phone layout audit (#206): `npm run audit:android-ui` (`scripts/android-ui-audit.sh`) boots the first AVD read-only, or reuses a running emulator. It builds and installs the debug APK, clears the app's data and sizes the screen to a 360 px-wide phone (`--width 412` etc.). Then `scripts/android-ui-audit.mjs` drives the WebView over DevTools: the welcome screen, Notes, a note, every mode from the bottom nav and More sheet, and every Settings tab, each in dark, light and RTL. It fails on page-level horizontal scroll, elements past the viewport edge, or horizontal scrollers missing from its `ALLOWED_SCROLLERS` list, and warns on clipped `overflow: hidden` boxes. It writes `report.md`, `report.json` and a PNG per step (default: a temp folder, or `--out DIR`), and exits non-zero on failure. Run it after phone layout changes; it isn't part of `npm run ci` (it needs an emulator). Navigation uses the `data-mode` attributes on the bottom nav and More sheet. `--serial ID` targets a physical phone, and **clears that phone's app data**.

Android parity (#149): edit [`docs/android-parity.json`](../android-parity.json), then `npm run parity:android` to regenerate [`docs/android-parity.md`](../android-parity.md). Selftest enforces every `MAIN_MODES` / `CAPABILITY_KEYS` id has a row. Budgets start from the spike AVD baselines; fill `measured` on physical devices before a store ship. Release checklist lives in the generated markdown. `npm run ci` optionally runs `cargo check --target aarch64-linux-android` when that rustup target is installed. Icon buttons use `IconBtn` (`aria-label` from `title`); TalkBack core loop is a manual checklist item.

Android release (#150):

- **applicationId** = desktop identifier `com.davidecondense.forgetmenote` (no `.android` suffix).
- **versionName** = semver from `package.json` / `tauri.conf.json` (same bump ritual as desktop).
- **versionCode** = Tauri formula `major * 1_000_000 + minor * 1_000 + patch` (e.g. `1.46.0` → `1046000`), written into `gen/android/app/tauri.properties`. Check with `node scripts/android-version-code.mjs` or `src/app/androidVersion.selftest.ts`.
- Build / collect / checksum:

  ```bash
  npm run release:android              # aarch64 APK + AAB → dist/android/
  npm run release:android -- --dry-run # print version plan only
  # Signed release (keystore never in-repo):
  export ANDROID_KEYSTORE_PATH=… ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=…
  npm run release:android
  ```

- Privacy summary for stores / installers: [`docs/android-privacy.md`](../android-privacy.md) (`allowBackup=false`, cleartext off in release).
- Human / later (do not block #150 agent close-out): generate & store the upload keystore, attach first signed APK+AAB to a GitHub Release (pre-release), Play/F-Droid listings, in-app APK update checker, R8 minify polish.

## Tests

- Prefer `*.selftest.ts` next to the module (plain asserts, no framework).
- `npm test` runs them all (`scripts/run-selftests.mjs`); one file: `npx vite-node src/path/to/file.selftest.ts`.
- `npm run test:rust` runs `cargo test` (Rust tests live in `#[cfg(test)]` modules; sync tests use a local bare git repo).
- `npm run ci` before every commit: typecheck, lint, selftests, build, `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test` (`scripts/ci.sh`); optional Android target check. Checks run locally only — no GitHub Actions for tests.

## Do not

- Edit Cursor plan files when the user attaches a plan and says implement it.  
- Commit `.env`, tokens, or model weights.  
- Force-push `main` / `master`.  
- Invent a backlog outside GitHub Issues (no new `tasks/`-style folders).  
- Silently auto-merge Git conflicts (ADR-0004).  
- Dump chat transcripts into the repo as documentation.
