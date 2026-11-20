## [Unreleased]

### Added

- Android: Assist stops cleanly when the phone runs hot or the battery drops to 15 % unplugged, keeping the partial reply with Retry. A new "Run long recipes only while charging" setting makes Weekly review ask first on battery (#187)
- Android: model downloads ask first on mobile data, naming the model and its size ("Download models on Wi-Fi only" in Settings → AI, on by default). Pickers follow the phone's RAM: the 2B Assist model needs 6 GB and Whisper small needs 4 GB (#186)
- Android: Read aloud behaves like a media app. It pauses for calls, other audio apps and unplugged headphones (and waits for you to resume), keeps reading with the screen off, and can be paused or stopped from its notification, the lock screen or headset buttons (#185)
- Developer: `npm run audit:android-ui` checks every phone screen on an emulator (dark, light and RTL) for content past the screen edge and sideways scrolling, and saves a report with screenshots (#206)
- Android: Assist works on the phone, fully on-device (llama.cpp runs inside the app). Phones get small models (Qwen3.5 0.8B by default, 2B offered) and a shorter prompt so the first word arrives in seconds. Leaving the app stops the reply and frees the model's memory; come back and tap Retry. Without a Needle runtime, the Command overlay shortcuts open the command palette. (#148)
- Android: Dictation and Read aloud now work on the phone, fully on-device (sherpa-onnx runs inside the app; no system speech services). The phone format bar has a mic: hold to talk, or tap to start and tap again to stop. Dictation models (Whisper tiny / base / small) and voices download only when you ask. Timed meeting transcripts and compressed audio files aren't supported on Android yet. (#147)
- Developer: `scripts/android-ai-bench.sh` benchmarks llama.cpp and sherpa-onnx in-process on connected Android phones; results and phone tiers recorded in ADR-0013. (#146)
- Search shows a "Similar meaning" section under the exact matches when the semantic index is on: notes about the same thing, even with different wording. Only plain-language queries are used; `#tag`, `is:` and other filters stay exact-only. (#184)
- Related notes also lists notes with similar content (labelled "similar") when the semantic index is on, even without shared links or tags. Uses the stored index only, so no model has to load. (#183)
- Semantic index (opt-in, Settings → AI → Assist): Assist can find notes by meaning, not just matching words. Uses an on-device Qwen3 Embedding model (downloaded only when you click Download) in a second llama-server that unloads after 3 idle minutes. The index lives in `.forgetmenote/embeddings/`, is never synced, re-embeds only edited notes, and never includes frontmatter, code or `tmn-lock` blocks. Turning it off deletes the index. (#110)

### Changed

- Android: the notes sidebar and editor use solid backgrounds without the background blur on phones, which is lighter on the GPU and battery. (#190)

### Fixed

- Android: Assist no longer fails with "Cannot resolve home directory" when checking its model (#187)
- Downloading a Read aloud voice, Dictation model, Assist model, Hugging Face GGUF or the semantic index model no longer fails with "Cannot drop a runtime in a context where blocking is not allowed" (#209)
- Android: every section header follows one phone pattern: titles never collapse, actions wrap to a second row when needed, header buttons and bottom-nav tabs are 44 px touch targets, and keyboard-shortcut tips are hidden on phones (#207)
- Android: the Notes list no longer scrolls sideways by a few pixels on phones (#206)
- Android: bottom-nav tabs show a short label under each icon (New, Notes, Brief, Calendar, Focus, More, or whichever modes you pin), sized to fit a 360 px phone in every language (#205)
- Android: the welcome screen no longer says "Open a folder" or calls vault zips "coming soon"; the vault name has a stacked label and a themed input, and disabled buttons stay readable (#204)
- What's new no longer opens on a brand-new install (it starts with the next upgrade), and it hides entries tagged for another platform, so phones don't list desktop-only changes (#203)
- Android: the app no longer asks for notification permission on launch or keeps asking after "Don't allow". It asks once, when you pick a due or event date, add an alarm or start a Focus timer; the Settings button can still ask (#202)
- Android: Library's header wraps cleanly on phones, Weather folds "Add by coordinates" away, Sync no longer says Git must be on PATH or suggests a terminal, and Review's empty state reads "No flashcards yet" instead of naming tmn-card fences (#201)
- Android: Focus centres its timer, stretches the name field and mode switch to the screen width and drops desktop "tray" wording; the Task board snaps one column per screen with a dot indicator (#200)
- Android: the Notes list shows the vault name instead of its storage path, keeps only Switch vault and Close vault in the footer, drops keyboard shortcuts from labels, hides empty Saved searches / Perspectives sections, and makes every row and button at least 44 px (#199)
- Android: notes open in one full-height view (Edit, with Preview one tap away) instead of Split, without the line-number gutter; the editor toolbar keeps Back, Edit/Preview and Format, and everything else moves into a grouped ⋯ menu (#198)
- Android: the Calendar header keeps previous / today / next in view and moves ICS import/export, agenda export and print into a ⋯ menu (#197)
- Android: the Morning brief header fits a phone ("Today · Fri, Nov 20", Read my brief plus a ⋯ menu), Getting started aligns its "Do it" buttons, and its Quick open step reads "Find a note by name" (#196)
- Android: Settings no longer scrolls sideways (theme, font and editor fields stack on phones), and Calendar shows all three view options with its actions on a second row (#195)
- Android: the More menu opens as a scrollable bottom sheet, so every entry including Settings is reachable; tapping outside it or the back gesture closes it (#194)
- Android: Quick capture asks for the text to save instead of failing with "This feature is not available on this device". On phones, error toasts sit above the bottom bar and clear when you switch section. (#193)
- Android: the Notes list gives the note tree the whole pane, so the first notes are no longer hidden under "Vault root" and nothing paints over a note you open. The views list there (duplicate of the bottom bar) is hidden on phones, and empty Saved searches / Perspectives shrink to their headers. (#192)
- Android: tapping a note in the list just opens it; it no longer also selects it and shows the "1 selected" bulk bar. Long-press still selects and opens the note actions. (#191)
- Android: the status bar is readable again (light icons on dark themes, dark on light), and the bottom bar no longer sits under the gesture handle. The app now uses the phone's real system-bar and camera-cutout sizes, including after rotation. (#189)
- Android: the welcome screen no longer slides off the right edge once a vault exists, and a tall welcome card scrolls from its top. Vaults on this device no longer show their internal storage path. (#188)
- Editor: the source pane (with line numbers) scrolls again in Edit and Split view. It used to grow to the note's full height and cut off everything below the fold.
- Read aloud no longer skips words and symbols. The offline voice silently dropped anything its lexicon lacked — digits, `%`, `&`, `$`, URLs, emoji, names and jargon. Numbers, years, dates, times, money and symbols are now spoken as words; links read as "link to example dot com"; unknown English words are split into known parts or spelled out. A selection that starts with indentation is no longer read as a code block, and currency (`$5 and $10`) or `a < b` in prose is no longer treated as math or HTML.

## [1.55.0] — 2026-11-13

### Added

- News: a Summarize button (sparkles, top right) asks Assist for one digest of the latest news in the current view — unread filter and feed selection respected, newest 40 items — shown above the cards, with Save to Inbox and Dismiss.

### Changed

- Desktop: the sidebar's Notes button now opens the same notes menu as the collapsed sidebar, instead of listing folders and notes inline in the sidebar. The inline list remains on phones.

## [1.54.0] — 2026-11-13

### Added

- Relax game Inkfall: a calm peg-board. Aim the launcher, drop a ball and watch it bounce down through the pegs; pegs it touches light up and clear, and clearing every goal peg finishes the board. Boards are generated from a seed out of arcs, rings, lattices, waves, spirals and slanted rows, with a turning ring or a sliding row and bumpers on later boards, and every goal peg is checked to be reachable. Chains make each peg worth more; bonuses for long chains, far bank shots, landing in the sliding cup, the last goal peg and clearing a whole pattern; eight power-ups, each with its own glyph. An endless run and a daily board, an aiming preview, fast-forward, the liquid background shared with Inkbreak (optional), and the board is saved after every shot (#178).

## [1.53.0] — 2026-11-13

### Added

- Relax game Inkfray: a real-time arena roguelike, next to the turn-based Inkdelve. Move freely, dash, and fight with a blade, a quill and a spell at once: quill hits leave marks that a blade hit cashes in, swings cut bullets out of the air, and spells leave enemies burning, chilled or shocked. Seven enemy kinds arrive in waves, with a boss every fifth room. Ink is kept between runs and spent on a permanent skill tree with four paths (Blade, Quill, Rune, Vigor); weapons and spells found in runs stay unlocked; boons last for the run. The profile and the run in progress are saved in the vault. Playable with mouse, keyboard only, or touch (#181).

## [1.52.0] — 2026-11-13

### Added

- Relax game Inkstrike: a brick-breaker roguelike where the ball is the hero. No paddle — click or use the arrow keys to turn the ball (each turn spends focus), keep it out of the abyss, and break bricks that shoot, bite, heal, split, explode, pull or boost. Rooms are generated and mirrored, harder every room, with a boss every fifth. Ten skills fire on triggers, and ten items and ten relics change what bullets, explosions, lightning and auras do, so builds chain. Gold is spent in a shop after each room and lost when the run ends; everything bought, the loadout and boss checkpoints persist (#180).

### Changed

- Inkstrike: loadout slots grow with depth — each boss beaten for the first time opens one more slot (skill, relic, item in turn, up to 6 / 5 / 6), so later runs combine more. The room now waits for your first click, tap or key, which launches the ball for free; health and focus are drawn on the field; an aim line shows where a turn would send the ball. The shop shows what a stat upgrade changes, how much gold is missing and when a purchase had no free slot; the loadout shows when each skill fires; “In this room” explains the brick kinds present. The layout fits a phone, and the meters no longer read 0 at the start of a room (#182).

## [1.51.0] — 2026-11-12

_Relax Inkdelve_

### Added

- Relax game Inkdelve: a quick turn-based roguelite. Eight generated floors with a boss on floors 4 and 8, eleven enemy kinds that show what they will hit next turn, six weapons that each strike a different pattern, armour, charms, six items, 26 relics picked one of three after each floor, shops and shrines, a daily run, and runs that resume after closing the app. Drawn with vector sprites; reaching new depths unlocks starting kits and more relics (#179).

## [1.50.0] — 2026-11-12

_News_

### Added

- News first lap: responsive article card grid with colour topic chips, feed config moved to Settings → News, skim toolbar links to settings (#160).

### Changed

- News cards show CSP-safe thumbnails: Media RSS / enclosure / HTML `content`–`summary` image URLs are cached under `.forgetmenote/feeds/thumbs/` and served via `asset:` (no remote `https:` images in the webview) (#160).
- Morning Brief headlines use a compact News-style card grid with colour topic chips and CSP-safe thumbnails when available; the section title opens the News pane instead of collapsing.

### Fixed

- News thumbnails: download every missing card image on refresh (no per-refresh count cap) with a progress bar; parallel fetches + short timeouts so the bar does not stall on the first huge JPEG; Settings → News can discard remote images above a chosen size (default 16 MB); allow asset protocol access to `.forgetmenote/…` on macOS/Linux (`requireLiteralLeadingDot: false`); sniff magic bytes for correct extensions; downscale multi‑MB RSS enclosures (e.g. NASA IOTD) to a ~960px JPEG card thumb; hide broken images instead of the WebView question-mark glyph.

## [1.49.0] — 2026-11-12

_Weather_

### Added

- Weather map (off until you turn it on): country outlines bundled with the app, with Precipitation (RainViewer radar for the past two hours, then the forecast), Clouds (NASA GIBS satellite infrared where a satellite covers the place, then the forecast), Temperature and Wind layers on one timeline — play / pause, a marked “Now”, the frame time and whether it is observed or forecast. Tiles and the forecast grid are fetched from Rust into a size-capped cache outside the vault; the CSP is unchanged. Sources and limits are in ADR-0009 (#157).
- Weather: add a saved place by precise latitude/longitude (optional name), with validation and coords shown on each place row; city search unchanged (#169).

### Changed

- Weather fills the main pane width; daily + hourly sit side-by-side above ~960px; weather styles live in `weather.css` (Sync stays 44rem) (#164).
- Weather pane body always fills the main column (beats the shared 44rem `tmn-pane` cap); wide layout keeps daily | hourly side-by-side; Sync still ~44rem (#175).
- Weather daily forecast is a table like hourly (day, sky, high/low with a week-relative range bar + legend, precip, wind); selecting a row still filters hourly.

## [1.48.0] — 2026-11-12

_Layout & shell_

### Added

- UI layout first lap: `--space-1…6` tokens, `Stack` / `Row` / `Card` primitives, Morning Brief static inline spacing moved to classes, Brief rules extracted to `brief.css` (#128).

### Changed

- CI fails if `style={{` usage in `src/**/*.tsx` grows past the #128 ratchet (`scripts/check-inline-styles.mjs`); panel migrations should lower the baseline (Part of #128).
- App frame styles stay in `shell.css` (~517 lines); Settings / Sync / Assist / sidebar / editor / calendar / Focus / and other panel rules live under `src/ui/panels/` and are imported from the shell; Mist / Graphite / Ink `--muted` nudged for WCAG AA on solid surfaces (#170).
- Static `style={{…}}` spacing/type layout migrated to `tmn-*` utilities in `layout.css`; CI ratchet lowered to 27 dynamic-only uses (#171).
- Shared layout chrome uses `tmn-*` names (`tmn-card`, `tmn-help`, `tmn-section-title`, …); Sync / Insight keep their feature classes only inside those trees (#172).
- Sidebar shows every main mode on the collapsed rail and expanded icon strip; Settings sits in the footer; the ⋯ More menu for modes is gone. Pinning only reorders (#161).
- Expanded sidebar: vault / note tree first, then a vertical labeled mode list, then saved searches and perspectives; collapsed rail unchanged (#174).
- Appearance theme chips are compact two-square swatches without card borders, denser grid; added Mist, Ivory, Graphite, Copper, Moss, and Ink palettes (#163).
- Morning brief fills the main pane; wide layout uses a dense two-column grid with weather/headlines spanning full width (#165).
- Morning brief header: day title as pane hero, Dismiss today as the primary action, secondary actions (notes / read aloud / export / rollover) as quieter ghosts; help kept for screen readers without pushing content down (#155).
- Focus, Relax, Review, and Settings fill the main pane width; wide layouts use two columns (timer|alarms, fun-fact|games, card|stats, settings sections); Sync stays ~44rem (#176).
- Settings top-level tabs split crowded subsections (Appearance, Editor, Weather, News, AI, Voice, Board, System, Vault); search and section deep-links still land correctly (#177).

### Fixed

- Restored Sync panel CSS classes (`sync-pane` / `sync-card` / …) that had been rewritten to `tmn-*` inside `sync.css` during #172 (#175).
- ProgressBar uses determinate fill when the label has a known total — including unitless `done / total` from Voice/lexicon downloads — and Whisper model progress now emits done/total MB so the bar tracks instead of ping-ponging (#168).
- Read aloud Sample / player: load synthesized WAVs through Rust (`tts_read_wav`) instead of WKWebView asset `fetch` (opaque “Load failed” was shown as “Could not play…”), unlock Web Audio on the click gesture before synthesis, and keep synthesize errors distinct from playback-stage messages (#162).

## [1.47.0] — 2026-11-12

_Android_

### Added

- Android spike: Tauri 2 project under `src-tauri/gen/android/`, desktop-only modules gated, mobile capability, ADR-0010; debug APK boots on an emulator (VaultGate / note markdown in app storage) (#136).
- Platform capability switchboard: one Rust command + TS store (`useCapability` / `IfCapable`) so Settings, Needle tools and VaultGate hide features this build cannot do; desktop stays unchanged; ad-hoc `os === "android"` checks are guarded in selftests (#137).
- Android vaults live under the app’s private `Vaults/<name>/` folder (ADR-0011): create / open / delete by name in VaultGate, uninstall warning, flush saves when the app is backgrounded, and re-scan the open vault on resume (#138).
- Phone shell first lap: single-pane notes list ↔ note, bottom nav for pinned modes, safe-area padding, Edit/Preview only (no split), and window min size down to 320×480 so 360px layouts fit; desktop ≥1000px unchanged (#139).
- Phone format bar above the keyboard (bold/italic/link/list/heading/checkbox/wiki/tag/code/slash, undo/redo, hide keyboard), `visualViewport` inset so the caret stays visible, larger preview tap targets for tasks and wiki links; status bar hidden on phone (#140).
- Touch first lap for tree actions: long-press opens a bottom action sheet on phone (right-click still works on desktop), Move to… uses a folder picker instead of a text prompt, HTML5 drag disabled off desktop, and hover-only chrome stays visible when `(hover: none)` (#141).
- Sync backend seam for Android: `SyncBackend` trait with desktop `CliGit` (system git); ADR-0012 picks `git2` over gitoxide and GitHub REST (#142).
- Android scheduled due-task notifications: channels (Tasks / Events / Alarms / Focus), permission, and cancel+reschedule of the next ~24 `@due` alerts on poll and when the app is backgrounded (#143).
- Android capture first lap: `forgetmenote://` deep links on mobile, disk-backed capture queue (text / URL / clip) drained when a vault opens, `shareTarget` capability, and Quick capture in the phone More sheet (#144).
- Android portable vault zip first lap: dialog allow-list remembers content URIs as well as paths, `tauri-plugin-fs` writes/reads those URIs, Settings → Export vault zip works via Save on mobile, and VaultGate can import a zip into a named managed vault (#145).
- ADR-0013: Android on-device AI direction — sherpa-onnx for Dictation/Read aloud later, llama.cpp in-process for Assist later, Needle optional with command-palette fallback; keep ADR-0008 (no OS speech); mobile AI capabilities stay off until #147/#148. Device benchmarks still open on #146 (#146).
- Android parity matrix first lap: `docs/android-parity.json` → generated `docs/android-parity.md` (mainModes, capabilities, key surfaces), selftest coverage, optional `cargo check --target aarch64-linux-android` in `npm run ci`, stub device matrix / budgets / release checklist (#149).
- Android build/release first lap: `applicationId` matches desktop (`com.davidecondense.forgetmenote`), `versionCode` from semver (Tauri formula), `scripts/release-android.sh` / `npm run release:android` (APK+AAB → `dist/android/` + sha256; Gradle signs when `ANDROID_KEYSTORE_*` is set), `docs/android-privacy.md`, working.md ritual (#150).

### Changed

- Android vault storage (ADR-0011): portable vault zip import/export is the supported uninstall-/device-move path; option C shared storage stays out of v1 (#138).
- Phone shell: Android hardware/gesture back pops overlays then note/mode stack (flush before leaving); Modals and palettes become bottom sheets on phone (#139).
- Phone format bar: native due/event date pickers on the bar so Insert actions work without a physical keyboard (#140).
- Touch parity: Board cards move via column select without HTML5 drag; Calendar time grid creates/opens events on tap on phone so scrolling is not stolen; desktop drag unchanged (#141).
- Android Sync: in-process `LibGit` (vendored libgit2) behind `SyncBackend`; mobile `gitSync` capability on; desktop still uses system git. Keystore-backed tokens still later (#142).
- Android notifications: schedule @due tasks, @event starts, and Focus alarms on their channels; Focus phase-end uses OS Schedule.at. Boot re-register / exact-alarm OEM policy still manual (#143).
- Android capture: Share sheet (`ACTION_SEND` text/images) routes into the capture queue via deep links; launcher shortcuts; mic/camera permissions declared. Destination sheet / camera insert still polish (#144).
- Android backups: without a folder picker, zips go to app-private `Backups/` (uninstall warning); Settings hides the path field on mobile. Vault zip / ICS / OPML already use the Save picker (#145).
- Android parity close-out: matrix rows match shipped Sync/capture/notifications/backups/phone-back; provisional performance budgets from the spike AVD; expanded device release checklist (TalkBack + fence smoke remain manual) (#149).
- Android release close-out: `allowBackup=false`, privacy note covers capture permissions + keystore recovery; pipeline ready — keystore + first GitHub Release attach stay maintainer (#150).

### Fixed

- Android APK launcher uses the forget-me-not icon (synced from `src-tauri/icons/android/` into `gen/android` before builds) instead of the stock Tauri/Android Studio placeholder.

## [1.46.0] — 2026-11-11

_Navigation, undo, appearance, tree & lightbox_

### Added

- Relax: the game frame shows your best result and streak; solving a puzzle plays a short win burst (skipped with reduced motion). Clear the meadow and Pairs get a daily board that is the same all day; Sudoku times each puzzle and keeps a best time; Snake gets bonus food that expires and glides between cells (#154).
- Collapsed mode rail shows user-pinned modes (default Notes / Brief / Calendar / Focus); right-click to pin, unpin, or reorder; badges include accessible names; prefs persist (#127).
- Preview lightbox for images and Mermaid diagrams (zoom, pan, ←/→, Copy, Reveal, Open in Library); optional `![alt|400](…)` width hint in preview and HTML export; Library thumbnails open the same viewer (#125).
- Note tree multi-select: ⌘/Ctrl-click, Shift-click / Shift+arrows, ⌘A, Escape; selection bar for bulk move, tag, delete and export; multi-drag onto folders; one Undo toast for the batch (#124).
- Appearance can follow the system light/dark setting or a daily schedule, with separate light and dark presets (#123).
- Undo toast for Trash / move / rename / task toggle / board card moves and archives / calendar time-blocks; ⌘Z outside the editor; confirms dropped where Undo is available (#122).
- Collapsed sidebar is an icon rail (⌘\\): every main mode stays one click away, logo/expand at the top, Settings pinned at the bottom; Notes opens a floating filter + pinned + recent + tree panel (#152).

## [1.45.0] — 2026-11-11

_Relax_

### Added

- Inkbreak: a faint liquid background that reacts to the ball, the paddle, broken bricks, caught tokens and cleared levels (off with “Visual effects”, with reduced motion, or without WebGL); particles, ball trails and a combo multiplier; eleven new power-ups including three hindrances (laser, sticky paddle, fireball, heavy ball, bomb, shield, magnet, fast ball, small paddle, reversed controls, fog) with a row of active effects; explosive, carrier and moving bricks; four more hand-made levels (#151).
- Three more Relax games: Sudoku (three difficulties, a daily puzzle, pencil marks, conflict highlighting, undo/redo, hints, auto-save), Pairs (four board sizes) and Snake (three speeds, optional pass-through walls, keys, swipe or on-screen buttons) (#134).
- Relax game Inkbreak: a brick-breaker with ten hand-made levels and an endless mode, two-hit and unbreakable bricks, four power-ups, mouse / touch / keyboard control, a “Slower ball” option, and colours taken from the active theme (#133).
- Relax game Clear the meadow: a mine-clearing grid puzzle in three sizes with a safe first reveal, an optional “No guessing needed” mode whose boards are solvable by logic alone, keyboard play (arrows, Enter, F), long-press marking on touch, and best times per size (#132).
- Relax game Letterbloom: guess a five-letter English word in six tries — Daily (one word per date, counts towards the streak) and Practice modes, hard mode, on-screen and physical keyboard, marks shown by shape and symbol as well as colour (#131).
- Relax section (More → Relax, “open relax” in the Command overlay, Perspectives): a hub for small offline games with a shared game frame (pause, restart, how to play), per-vault stats, and an optional “Relax for the break” offer when a Focus pomodoro break starts (#129).

## [1.44.0] — 2026-11-11

_Morning brief & onboarding_

### Added

- Morning brief sections can be shown/hidden and reordered (Customize + Settings persistence), with a summary line, collapse toggles, optional hide-empty, and a wide two-column layout; Read aloud follows the same order (#126).
- First-run onboarding: optional starter notes on Create vault, a dismissible Getting started checklist on the Morning brief and empty editor, and Settings → General to show it again (#121).
- Morning brief resurfacing: On this day (week / month / prior years) and optional Rediscover of older notes; mute per note; Settings toggles; included in Read aloud when present (#120).
- Fun fact of the day in Relax and on the Morning brief: 76 curated facts checked against a source, picked offline by date (same fact all day, no repeats until the list is used up); Another, Copy, Save to today's Daily note, Read aloud, hide a topic; “fun fact” in the Command overlay; included when the brief is read aloud (#130).

## [1.43.0] — 2026-11-11

_Command palette, meetings & vault doctor_

### Added

- Vault doctor checks broken heading anchors, missing media, malformed `@due`/`@event`, flashcards, frontmatter, orphan/empty notes, case-colliding paths, stale Assist/SRS/board/history meta, and cloud-folder conflict copies; severity filters, confirm-gated fixes, copy-as-markdown, Morning brief error badge, and Needle `run_vault_doctor` (#119).
- Meeting capture: record (Insert / Needle `record_meeting`) or Library → Make meeting note → `Meetings/` note with audio, chunked on-device Whisper transcript (`[mm:ss]` seeks in preview), optional Assist summary/actions with a confirm step before tasks; cancel keeps the audio (#118).
- Command palette from Quick open: type `>` (or ⌘⇧P) to run app actions by name without Needle; shortcuts and the cheatsheet share one chord table (#117).

## [1.42.0] — 2026-11-11

_Templates, recurrence, rollover & history_

### Added

- Note templates expand `{{date}}` / `{{date±Nd}}` / `{{time}}` / `{{week}}` / `{{weekday}}` / `{{clipboard}}` / `{{selection}}` / `{{cursor}}` (slash insert and create); Settings → Vault can pick separate templates for Daily, Weekly, Quick capture and Clipping (#116).
- Richer recurrence on `@due` / `@event`: `every:year`, intervals (`every:2week`, `every:3month`, …), `every:weekday`, and named weekdays (`every:mon,thu`); Calendar / Upcoming / completion advance, reminders after Quit, ICS import/export, and the Format → Repeat picker follow the same shorthand (#115).
- Daily note rollover: Settings → General (Off / Ask / Always) can carry unfinished tasks from recent Daily notes into today under `## Carried over`; Move marks the source with strikethrough + a wiki link to today, Copy leaves sources open; Morning brief offers Carry over unfinished (#114).
- Note history shows what a snapshot changed: a line diff against the current note (or against the previous snapshot), with unchanged stretches folded, Copy snapshot, and Copy lines only in the snapshot for partial recovery; ↑/↓ moves through snapshots (#113).

## [1.41.0] — 2026-11-11

_Flashcards_

### Added

- Assist recipe “Flashcards” (also `/cards` in the editor): drafts question-and-answer cards from the selection or the note; you tick, edit and insert the ones you want under a `## Flashcards` heading. Malformed drafts and cards the note already has are left out (#112).
- Flashcards: cloze deletions (`{{answer}}`, `{{answer::hint}}`) and reversed cards (`reverse: true`) in a `tmn-card` fence; Review gains a 30-day due forecast, retention and streak, a new-cards-per-day cap, “this note only”, Undo, and keys (Space, 1–4, Z) (#111).

### Fixed

- Flashcard progress no longer resets when a card is added above another or its front is lightly edited: ids are based on the note and front, and existing progress is carried over (#111).

## [1.40.0] — 2026-11-11

_Search, wiki & editor_

### Added

- `tmn-query` views: optional `view: table|count|tasks`, `columns:`, `sort:`, `group:` and `limit:` lines before the query turn a fence into a table, a single count, or a task list with working checkboxes; HTML export writes the static equivalent. Fences without option lines are unchanged (#109).
- Search language: `"exact phrase"`, negation (`-word`, `-#tag`, `-path:`), several tags at once, `path:` / `folder:`, `category:`, `modified:7d` / `modified:>date`, `is:open|done|waiting|deferred`, `due:today|week|YYYY-MM-DD` and top-level `OR` — in the Search panel (with a syntax help), Saved searches and `tmn-query`. Existing queries return the same results, except that `#a #b` now requires both tags (#108).
- Wiki link peek: hovering or keyboard-focusing a wiki link in the preview shows the start of the target note (or the section of the linked heading) with an Open button; scripts, canvases and locked blocks appear as placeholders. Toggle in Settings, General (#107).
- Renaming or moving a note offers to update the wiki links that would stop pointing to it (`[[Note]]`, aliases, heading anchors, transclusions; code is left alone). Updated notes get a Note history snapshot first (#106).
- Editor autocomplete: `[[` suggests notes (fuzzy, with a “Create new note” row), `[[Note#` suggests that note's headings, `#` suggests existing tags, and frontmatter `tags:` / `category:` suggest existing values — never inside code (#105).

## [1.39.0] — 2026-11-11

_Workspace shell, themes & resilience_

### Added

- Insight note graph: zoom/pan (+ reset), active-note pulse, find/jump, denser label/edge readability (#95).
- Eight more theme presets (Ocean, Slate, Ember, Nord, Rose, Sand, Paper, Dusk) — 14 total (#104).
- Sidebar note context menu: Open, Rename, Duplicate, Reveal, Delete (right-click / Shift+F10) (#94).

### Changed

- Workspace editor content / dirty / save live in an editor session module; shell entry `Workspace.tsx` re-exports `workspace/WorkspaceApp.tsx` (#98).
- Theme preset chips in Settings show a two-square color preview instead of a yin-yang disc (#92).
- Workspace main-mode panels (brief through note/canvas/empty) live in `src/app/workspace/MainModePanel.tsx` behind a workspace context bag — same behaviour, thinner shell (#80).
- Settings is split into tab modules (General / AI / System / Vault) under `src/app/settings/`, with shared section ids and spacing helpers in `shell.css` — same behaviour, smaller shell (#81).

### Fixed

- Theme preset chips show their two-square bg|accent swatches again (WebView rejected `to inline-end` gradients) (#103).
- ⌘⇧N / Ctrl+Shift+N no longer steals the OS shortcut while the app is in the background; Quick capture works when focused, with an optional Settings toggle for global grab (off by default). Tray Capture is unchanged (#96).
- A backend panic no longer silently kills the app: release builds unwind so long-running commands can return an error, every panic writes a local crash log, the next launch shows a notice with Open log / Copy / Dismiss, and Assist offers Retry when a thread was cut off mid-answer (#91).
- In release builds, the editor line-number gutter stacked above the note text instead of beside it: Tauri's CSP nonce was blocking CodeMirror's runtime styles. `style-src` is no longer nonced so `'unsafe-inline'` keeps working; script hashing is unchanged (#83).

## [1.38.0] — 2026-11-11

_Read aloud_

### Added

- Shared download ProgressBar for Assist, Dictation (Whisper) and Read aloud Voice installs — determinate when totals are known, indeterminate otherwise, with progressbar semantics (#158).
- Export a note or the Morning brief as a single offline WAV (speakable chunks, progress + cancel, save dialog) (#89).
- Settings → Read aloud: download/delete Voices, sample offline, defaults (voice per language, speaker, speed, read code, paragraph pauses) — on-device only, never the OS speech engine (#88).
- Read aloud player in the editor: toolbar controls, ⌘⌥R / Ctrl+Alt+R, sentence highlight, Command tool, Morning brief button; Dictation / note switch / vault close stop playback (#87).
- Speakable text extraction for Read aloud: markdown → sentence chunks with source ranges (frontmatter, tasks, links, wiki-links, code/math skips, tables, CJK/Arabic) (#86).
- Offline Read aloud engine: sherpa-onnx TTS sidecar, downloadable Voices (Kokoro + Piper), and `tts_synthesize` / download / cancel commands — no OS speech APIs (#85).

### Fixed

- Read aloud Sample and playback use Web Audio instead of HTMLAudioElement blob: URLs, avoiding WKWebView “Load failed”; failures map to localized messages (#159).
- Read aloud Sample and playback no longer fail with “This operation is not supported” on macOS: synthesized WAVs play through a `blob:` URL instead of the asset protocol as `<audio src>` (#156).

## [1.37.0] — 2026-11-11

_Weather_

### Added

- Weather mode shows detailed Open-Meteo forecast: now (feels-like, wind, humidity, pressure, UV, sunrise/sunset), next-hour rain bars, 48 h hourly table, 14-day daily list, air quality, local attention lines, and multiple saved places (Brief still uses the primary); map/radar deferred to #157 (#153).
- Command overlay: “open weather” and “what’s the weather” (Needle tools `open_weather` / `weather_report`) (#102).
- Weather panel (`mainMode`): More menu entry, refresh, change city; same forecast strip as Morning Brief (#101).
- Morning Brief shows a today + multi-day weather strip for the saved city (or a prompt to choose one in Settings) (#100).
- Weather location in Settings (city search via Open-Meteo): save place + °C/°F, geocode and forecast commands with cache — nothing fetched until a city is set (#99).

## [1.36.0] — 2026-11-11

_News, Profile & cloud sync_

### Added

- News starter pack: Space / astronomy feeds, more world/tech/science/AI sources, and a topic-grouped Follow picker (#97).
- News: a built-in feed reader (More → News) for RSS, Atom and RDF feeds, with 18 suggested sources (world, Italy, tech, AI, science), OPML import/export, unread filter and Save to Inbox. It's off until you turn it on; then only the listed feeds are fetched, unchanged feeds cost a single request, and items are shown as plain text with no remote images (#76).
- Profile (Settings → AI → Profile): tell Assist about yourself, your interests, topics to follow or mute, and your preferred tone and language. It's plain text in the vault (not synced), Assist follows it, and News uses it for ranking. Optional "learn from what I read" only suggests interests; nothing is added without your OK (#78).
- Morning brief headlines: when News is on, the brief shows your top unread headlines (ranked by your profile, muted topics hidden) and can summarize them with Assist; the summary goes into your daily note only when you click Insert. Turn it off or change the count in News → Feeds (#77).
- Offline sync: when GitHub can't be reached, edits stay committed on this device, the status shows "Offline · N waiting" instead of an error, and auto-sync retries (30 s, 1 m, 2 m, 5 m, then every 15 m, or right away when the connection returns). The Sync panel always shows how many changes are waiting to upload (#32).
- Cloud folder: a vault inside iCloud Drive, Dropbox, Syncthing, OneDrive or Google Drive shows its provider on Sync, lists the conflict copies the cloud app creates (Keep original / Use this copy / Keep both; replaced files go to Trash), downloads iCloud files that aren't on this Mac yet, and warns when a `.git` folder sits inside the cloud folder (#31).
- Web clipper: save a web page as a clean markdown note in `Clippings/`, tagged `read-later`, with a "Read later" saved search added the first time. Clip from Quick capture when the clipboard holds a link, from ⌘⇧K ("clip https://…"), from News ("Clip article"), or with the bookmarklet in Settings → Capture, which can send just your selection and always shows a preview before saving. Clips count as a profile signal when learning is on (#33).

## [1.35.0] — 2026-11-11

_Assist models & runtime_

### Added

- Add any GGUF model from Hugging Face: paste a repository, pick a quantization (split models handled), and it downloads with checksum verification; an optional token (stored in the Keychain on macOS) covers gated models. Settings also lists installed models with their size on disk so you can switch or delete them (#74).

### Changed

- Settings → AI tab: short intro, Assist → Dictation → Read aloud → Profile order, clearer section spacing (Profile visually secondary) (#93).
- Model downloads (Assist GGUF models, dictation models) now resume after a dropped connection or restart instead of failing after 10 minutes, are checked for the expected size, refuse to start when the disk is too full, and can be cancelled from Settings (#71).
- Assist now runs GGUF models through a bundled llama.cpp server that stays loaded between messages (the first reply loads the model, later ones start instantly), uses each model's own chat format, and has a Stop button. It's the default engine unless you picked cactus. The default model is now Qwen3.5 0.8B (download verified by checksum); the old SmolLM2 download links no longer worked (#72).
- Assist offers models from 0.5 GB (Qwen3.5 0.8B) up to 21 GB (Qwen3.6 35B-A3B), shows each one's size, license and whether it fits this computer's memory, and by default suggests the best model that fits (e.g. Qwen3.6 35B-A3B on a 32 GB Mac, Qwen3.5 4B on 8 GB). Every download is checked against its published checksum (#73).
- Long Assist chats no longer overflow the model: the oldest messages are left out to fit (instructions, note memory and your latest message are always kept), and the reply says so (#75).

### Fixed

- Assist with Web search no longer quits when a results page contains accents, dashes or other non-ASCII text; snippets reach the model as correct UTF-8 (#90).

## [1.34.0] — 2026-11-11

_Accessibility & localization_

### Fixed

- On Windows, AltGr+digit (used to type `{ [ ] }` on many layouts) was swallowed by the Perspective shortcut, even in the editor and when no Perspective used that slot (#57).
- Error messages could appear behind open dialogs, showed raw system text, and weren't announced to screen readers; a success message could also vanish early. Messages now sit above every dialog, common errors read in plain words (raw text under "Details"), and they're announced (#58).
- A stray click outside the audio recorder threw away a recording in progress. Clicks outside are now ignored while recording or saving, Escape stops and saves the recording, and keyboard focus stays inside the recorder (#59).
- Note history and the board's "link task" picker didn't close with Escape or keep keyboard focus inside; both now use a shared dialog component (#60).
- The shortcuts list and sidebar tips showed Mac symbols (⌘ ⌥ ⇧) on Windows and Linux and listed non-keys like "Mic" as keys. Shortcuts now show Ctrl / Alt / Shift there, and mic, dictation and syntax tips moved to an "Other ways" section (#61).
- Secondary (muted) text was below the WCAG AA contrast minimum in the dark, midnight, forest and chalk themes; it now reaches at least 4.5:1 on every surface. The smallest labels (0.62–0.66rem) were raised to 0.68rem (#62).
- Several labels stayed in English in every language: Insight charts and tag manager, the note metadata bar, heading outline, note tree, calendar day panel, audio meters, "Clear filters" and the system-dictation hint. They're now translated (#63).
- Arabic (right-to-left): spacing, borders and text alignment now mirror correctly throughout the app, and back / previous / next arrows and folder chevrons point the right way (#64).
- The note tree works from the keyboard: it's one Tab stop, arrows move and expand/collapse, Enter opens, and M moves the selected note to another folder. Screen readers now hear it as a tree (#65).
- Toolbar menus (More, Sort, Filters) work from the keyboard: arrow keys, Home/End, focus moves into the menu and back to its button, and Escape closes only the menu. The current sort order is announced as checked (#66).
- The calendar works from the keyboard: arrow keys move between days (Page Up/Down change month), Enter opens the day, each day is announced with its full date, and the day view has a "New time block…" button for creating blocks without dragging (#67).
- Narrow windows: the sidebar can be hidden (button or ⌘\\ / Ctrl+\\) and resized by dragging or with the arrow keys; below 1000px split view stacks vertically and the Assist panel overlays the editor instead of squeezing it (#68).
- Note history, Trash and the media Library showed "nothing here" while still loading; they now show a loading indicator until the list arrives, and Sync shows a spinner while working (#69).
- New shortcuts: ⌘, (Ctrl+,) opens Settings and ⌘1–⌘6 switch to Note, Calendar, Focus, Library, Brief and Insight. Settings tabs follow the standard keyboard pattern (arrow keys, Home/End, one Tab stop) (#70).
- 105 interface strings (Settings tabs, themes, templates, history, saved searches, Perspectives, PDF pane and more) showed in English in every other language; they are now translated in all 11 locales, and a selftest catches untranslated keys (#35).

## [1.33.0] — 2026-11-11

_Stability & vault integrity_

### Changed

- Large vaults: re-indexing after a save no longer re-parses every note or scans the note list per link (5,000 notes: ~5.8 s → ~15 ms in the selftest), and opening a vault reads notes in batches (#45).
- Typing no longer re-renders the note tree and upcoming-tasks sidebar on every keystroke (#51).
- `npm run ci` runs all checks locally: typecheck, ESLint (React hooks rules), selftests, build, `cargo fmt --check`, `cargo clippy -D warnings` and `cargo test`. The Rust code was formatted once with `cargo fmt` (#56).

### Fixed

- Edits typed while a note was being saved could be marked as saved and lost; saves are now serialized and only mark the note clean when the editor matches what was written (#39).
- Quitting from the tray, with ⌘Q, or by closing the window could drop the last edits still waiting to be saved; quit now saves first, and closing a vault no longer drops a pending save (#40).
- Sync could commit and push conflict markers after a failed rebase. It now commits local work before pulling, refuses to run during a rebase, with unmerged files or on a detached HEAD, and stops on unexpected pull errors (#41).
- The window no longer freezes during sync, GitHub sign-in, Assist, dictation, backups, exports or S3 uploads: those commands now run off the main thread, and git operations on the vault are serialized by one lock (#42).
- A crash or power loss while saving could leave a note or settings file empty. Notes and app state are now written atomically, and an unreadable `settings.json` / `config.json` is kept as `*.corrupt-*`, reset to defaults, and reported once (#43).
- Git, the AWS CLI, Whisper, Needle and Assist runtimes could hang forever or deadlock on noisy output. They now run with timeouts, stderr is read separately, the process and its "Still running…" ticker are always cleaned up, and SSH remotes fail fast instead of waiting on a hidden prompt (#44).
- A sync flooded the app with thousands of file events, and a change landing right after a save could be missed. The watcher now ignores `.git/` and `.forgetmenote/`, sends one batch per burst, and the open note is reloaded whenever disk differs from what the app last wrote (#46).
- Note history only covered the last few seconds of typing. Snapshots are now taken at most every 5 minutes (and always before a restore), 50 are kept, notes with similar paths no longer share history, and renaming a note keeps its history (#47).
- Changing two settings at about the same time could silently undo one of them, and every note click rewrote `settings.json`. Settings changes now update only their own keys under a lock, and remembering the last open note is debounced (#48).
- A rendering error in one block or panel (e.g. a malformed diagram) blanked the whole window. The preview, each main panel and the app now show a recovery card instead, after saving pending edits (#49).
- Periodic backups left out flashcard progress, boards, history, trash and settings, could include earlier backups when the backup folder was inside the vault, and a failed run left a partial zip that pushed out good ones. Backups now include app data, skip the backup folder and symlinks, and only appear once complete. Exporting a vault zip for sharing still leaves app data out (#50).
- Renaming a note only by letter case (`note.md` → `Note.md`) failed with "already exists" on macOS and Windows (#52).
- Hardened vault path checks: a symlinked folder pointing outside the vault is caught even for new files, checks fail closed if the vault path can't be resolved, and notes can no longer be written as non-Markdown files or inside `.git/` or app data (#53).
- Some failures were silent: a broken git repo looked "clean", index errors were dropped, and unreadable notes vanished from search, tasks and the calendar. These now show a message. The GitHub token file is now readable by your user account only (#54).
- File export/import (ICS, agenda, note HTML/Word, vault and HTML zips, static site, Assist recipes) now uses dialogs opened by the app's backend, and the backend only reads or writes paths you picked there, so a compromised page can't touch arbitrary files (#79).
- A checklist item inside a code block was counted as a task: it showed up in the task list and calendar, and clicking a later checkbox in the preview could toggle the wrong line. Tasks in fenced code are now ignored. `npm test` runs all selftests and `npm run test:rust` the Rust tests (#55).

## [1.32.0] — 2026-11-06

### Added

- **Conflict timeline** — After GitHub rebase conflict, Sync lists unmerged paths with Ours / Theirs / Open / Open both / Copy path, optional non-overlapping markdown merge, Continue / Abort rebase; auto-sync navigates to Sync; never silent merge

---

## [1.31.0] — 2026-11-06

### Added

- **Flashcards (`tmn-card`)** — Front/`---`/Back fences in notes; preview flip; SM-2-ish schedule in `.forgetmenote/srs.json`; More → Flashcard review (Again/Hard/Good/Easy); Insert stub; HTML export as static Front/Back

---

## [1.30.0] — 2026-11-06

### Added

- **Import from Obsidian / Logseq** — Settings → Vault wizard: dry-run path map (journals → `Daily/`, weeklies → `Weekly/`, attachments → `media/`); copy into the open vault after confirm; source folder never modified; Dataview/embeds reported as unknowns

---

## [1.29.0] — 2026-11-06

### Added

- **Live query blocks (`tmn-query`)** — Fence a Search query in a note; preview shows a live hit list (cap 80) from the vault index/tasks; click opens note/line; HTML export expands to a static markdown snapshot (read-only, no checkbox persist)

---

## [1.28.0] — 2026-11-06

### Added

- **Assist actions with confirm** — Settings-off-by-default allowlist (create note, open daily, append, checklist); Assist proposes via `assist-actions` fence; always confirm before vault writes; optional `.forgetmenote/assist/actions.jsonl` audit

---

## [1.27.0] — 2026-11-06

### Added

- **Task board** — Local Trello-like columns/cards (More → Task board); vault persist under `.forgetmenote/boards/`; link notes/checklist tasks; due dates on Calendar; optional move-to-Done when a linked task is checked

---

## [1.26.1] — 2026-11-06

### Fixed

- **Model loading feedback** — Needle overlay and Assist show phase status + elapsed seconds while waiting; Assist throttles token UI updates; Rust heartbeats during sidecar waits so cold model loads no longer look frozen

---

## [1.26.0] — 2026-11-06

### Added

- **Time blocking** — Calendar day/week timed grid: drag to create `@event(YYYY-MM-DD HH:MM-HH:MM …)` on daily notes; move/resize with 15m snap; optional event end time in markers

---

## [1.25.0] — 2026-11-06

### Added

- **OpenDyslexic preview font** — Settings → Fonts choice for markdown preview (split + readable); local OFL face; editor and chrome fonts unchanged

---

## [1.24.0] — 2026-11-06

### Added

- **Space-switcher** — Perspectives as desks: accent, icon, ⌘⌃1–9 / Ctrl+Alt+1–9 slots; header chip + edit modal; switch restores filters, folders, and optional main mode

### Changed

- **Boot theme** — caches last appearance and defaults the native window background to dark to avoid a white flash on launch

---

## [1.23.0] — 2026-11-06

### Added

- **Note-scoped Assist memory** — sticky per-note facts in the Assist rail (`.forgetmenote/assist-memory/`, 4 KB cap); injected into prompts; cleared when the note is trashed

### Changed

- **What's New modal** — structured release notes layout (grouped bullets, sticky dismiss) instead of raw markdown

---

## [1.22.0] — 2026-11-06

### Added

- **Diff-aware rewrite** — Assist Summarize / Grammar / recipe proposals show a line diff; Replace stays disabled until the diff is focused; Discard clears the proposal

---

## [1.21.0] — 2026-11-06

### Added

- **Transclusion** — Preview and HTML export resolve `![[Note]]` / `![[Note#Heading]]` from the search corpus (depth ≤3, cycle stubs, missing → wiki create)

---

## [1.20.0] — 2026-11-06

### Added

- **Unlinked mentions** — Backlinks rail lists plain-text mentions of this note’s stem from the search corpus; Wrap as `[[wiki]]` after confirm (min-length filter; skips fences)

---

## [1.19.0] — 2026-11-06

### Added

- **Map modes** — Insight note graph filters: All, Tag, Folder, Open tasks, Wiki-only; last mode/tag/folder persisted; node positions preserved across flips

---

## [1.18.0] — 2026-11-06

### Added

- **Breadcrumb + trail** — in-session note history (⌘[ / ⌘], cap 50) and folder path crumb under the editor title that focuses the sidebar tree

---

## [1.17.0] — 2026-11-06

### Added

- **Focus ↔ task** — start Focus from a checklist line; on work/countdown complete Ask / Always / Never mark the task done and append `@focus`; Quit agent reminder still notify-only

---

## [1.16.0] — 2026-11-06

### Added

- **Project rollup** — folder and tag open-task badges (overdue tint + next due in tooltip); badge click opens Task Inbox scoped to that folder or tag

---

## [1.15.0] — 2026-11-06

### Added

- **Voice → structured** — optional Extract… after on-device dictate or audio-note transcript; local Assist proposes title/tags/@due/@event; editable confirm with Insert below / Replace / Discard

---

## [1.14.0] — 2026-11-06

### Added

- **Zen / typewriter** — distraction-free writing (`⌘⌥Z` / Esc): hide sidebar and Ambient, center ~42rem column, optional caret-centered typewriter scroll; split forces edit; composes with Readable

---

## [1.13.0] — 2026-11-06

### Added

- **Vault doctor** — actionable health check: create wiki stubs (and Fix all), reveal/trash orphan media (soft trash for any vault file), open duplicate dailies / trash extras; report refreshes after fixes

---

## [1.12.0] — 2026-11-06

### Added

- **Assist recipes** — offline presets (Weekly review, Meeting → actions, ELI5, Critique) plus user CRUD in Settings; Assist menu runs them; vault file `.forgetmenote/assist-recipes.json` with JSON export/import

---

## [1.11.0] — 2026-11-06

### Added

- **Readable mode** — preview-only reading layout (`⌘⇧R` / Esc): softer type, ~42rem measure, MetaBar and toolbar extras hidden; print styles aligned; persisted per vault

---

## [1.10.0] — 2026-11-06

### Added

- **Bidirectional wiki create** — Create & open missing `[[wiki]]` can append a reciprocal link under `## Links` on the new note (checkbox, default on)

---

## [1.9.0] — 2026-11-06

### Added

- **Waiting / deferred tasks** — `@waiting(Name)` and `@defer(YYYY-MM-DD)` on checklist lines; Inbox chips; Format + slash helpers; defer surfaces in Upcoming; waiting-only never notifies

---

## [1.8.0] — 2026-11-06

### Added

- **Inbox note** — optional Capture to Inbox (`Inbox.md`); File to daily / folder / note with backlink
- **Morning brief** — vault-open pane for overdue tasks, today’s events, pins, and dailies; Assist “3 priorities” with explicit Insert
- **Context capture** — source/time stamps on captures; optional macOS frontmost app; Inbox append headings

---

## [1.7.0] — 2026-11-06

### Added

- Appearance: comfortable / compact density + optional custom CSS file path
- Vault health check (broken wiki, orphan media, duplicate Daily notes) in Settings → Vault
- In-app What’s New modal after upgrade (CHANGELOG highlights; `lastSeenVersion`)
- User-triggered GitHub Releases update check (Settings → Updates; `owner/repo`)
- Editor spellcheck toggle; larger hit targets for coarse pointers
- Tray tooltip overdue count on all platforms when Focus is not owning the tray

---

## [1.6.0] — 2026-11-06

### Added

- Video embeds: local `media/` mp4/webm/mov in preview + library; YouTube/Vimeo/Loom links → iframe (Insert / paste URL)

---

## [1.5.0] — 2026-11-06

### Added

- Periodic local vault backups (Settings → Vault): folder, interval, retain N zips, Back up now; timer while app runs
- Multi-vault search: optional scan of recent vaults with vault-name badges (Search panel)
- Encrypted note blocks (`tmn-lock` fences via Insert → Encrypt selection); preview Unlock; excluded from index/search
- Focus start/end chimes + optional ambient bed (Settings → Background); quiet hours mute audio
- Needle pause/resume/reset Focus timers by label; named `add_focus_timer`
- Insight weekly focus-minutes chart from `sessions.jsonl`

---

## [1.4.0] — 2026-11-06

### Added

- Whisper STT: tiny/base/small ggml sizes + broader speech languages (UI-locale set + Auto) in Settings
- Global quick-capture hotkey (`⌘⇧N` / Ctrl+Shift+N) while the app runs, including hidden to tray
- Publish static site: HTML folder export with index + relative wiki/media links (Settings → Vault)
- Remote media via AWS CLI S3 upload + URL map; Media Library upload / remote link badges

---

## [1.3.0] — 2026-11-06

### Added

- Assist chat streams tokens live (cactus callback + llama stdout) instead of wait-for-complete
- Assist model catalog in Settings (LFM2-VL / Qwen3 cactus + SmolLM2 360M/135M GGUF) with download-on-select
- Assist vault context (keyword RAG over local notes; Use vault toggle; embeddings deferred)
- Assist conversation persistence (`.forgetmenote/assist/` current + archived threads; New chat / Threads; Settings opt-out)
- Needle update/delete calendar `@event` tools (match by title + optional date)
- Calendar agenda HTML export + print (day view or week of focused day)
- Natural-language due/event dates in Format (“When…”) and slash (`/due tomorrow 3pm`)

---

## [1.2.0] — 2026-11-06

### Added

- Saved searches and named perspectives (sidebar layouts) in vault settings
- Insight activity heatmap + streak from Daily notes and focus sessions
- Related notes (wiki / backlink / shared-tag proximity) beside Backlinks
- KaTeX math and Mermaid diagrams in preview + HTML export
- PDF annotation pane (`pdf:` frontmatter / first `.pdf` link)
- Batch HTML zip export by folder, tag, or all notes (Settings → Vault)

---

## [1.1.0] — 2026-11-06

### Added

- Format menu: insert / align GFM tables and Obsidian-style callouts (`> [!note]` / tip / warn / important)
- Pinned notes in vault settings (sidebar Pinned block)
- Multiple named note templates (Settings + pick on create / Needle `template`)
- Editor slash commands (`/due`, `/event`, `/focus`, `/table`, `/callout`, `/template-…`, `/summarize`)
- Local note version history (snapshots under `.forgetmenote/history/`, restore from Note menu)
- Appearance presets (midnight / forest / chalk / high contrast), UI + editor font pickers, accent override
- Settings tabs + search for settings sections
- CodeMirror syntax colors follow the active palette

### Changed

- Settings Appearance is preset/font/accent home; vault templates live under the Vault tab

---

## [1.0.0] — 2026-11-06

First stable release. Local-first notes with optional GitHub sync, vault calendar & focus, on-device speech, Needle commands, and Assist chat.

### Highlights

- Transparent app icon (forget-me-not on alpha) for macOS Dock / Finder
- **Local Assist** side rail (`⌘⇧A`): cactus-engine tiny model by default; Advanced llama.cpp/GGUF; Use web; summarize / grammar with Copy / Insert / Replace
- Needle tools for Focus control and calendar `@event` creation
- Documented versioning, README refresh, expanded Desiderata

### Added

- Assist runtime (`~/.forgetmenote-app/assist`), Settings download + Advanced backend picker
- `pause_focus` / `resume_focus` / `reset_focus` / `add_focus_timer` / `add_calendar_event` command tools
- Export via Needle (`export_pdf` / `export_html` / `export_docx`)
- Live listen HUD + hold-to-talk (`⌘L` / `⌘⇧L`)
- Multi-timer Focus (H:M:S, laps, primary tray ownership)
- Changelog, semver **1.0.0**, version line in Settings

### Changed

- Default product version line promoted to **1.0.0**
- README feature table, badges, and icon presentation

### Fixed

- Focus last-timer delete affordance; stopwatch millisecond display

---

## [0.9.0] — 2026-11-05

On-device command layer and Focus workspace overhaul.

### Added

- Needle 3 + Whistle voice / NL overlay (`⌘⇧K`); Settings runtime install
- Confidence-gated vault actions (create/open note, daily/weekly, capture, search, modes, sync)
- Focus rebuilt as multi-timer workspace with presets and session logging polish
- Editor save-status pill; shortcuts help table; chrome non-select

### Changed

- Hardened `create_note` / `open_focus` tool descriptions to reduce misfires

---

## [0.8.0] — 2026-11-03

Boards, richer export, and i18n surface area.

### Added

- `tmn-canvas` whiteboard boards (freehand, stickies, snap grid)
- Single-note **DOCX** export alongside HTML / print-PDF
- UI translations across 12 locales
- Multilingual Whisper STT language prefs (en / it / auto)

### Changed

- Light theme paper surfaces and semantic color tokens finalized for 0.8

---

## [0.7.0] — 2026-11-01

Capture, audio notes, and near-realtime transcription.

### Added

- Insert → Dictate (on-device Whisper sidecar + local ggml weights)
- Audio note capture overlay (meters + spectrogram); library Transcribe
- System dictation bridge (OS voice typing)
- Live on-device transcript windows during capture (~3s)
- macOS microphone permission guidance

### Fixed

- Media paste/drop MIME→ext handling for screenshots and images

---

## [0.6.0] — 2026-10-28

Calendar, time-of-day due, and Focus timers as first-class modes.

### Added

- Vault calendar (month / week / day) over `@due` and `@event`
- Due date **+ time**, recurrence (`every:day|week|month`), Format helpers
- ICS import/export (simple RRULE ↔ `every:*`)
- Daily notes (`⌘⇧D`) and weekly notes (`⌘⇧W`)
- Focus panel: pomodoro, countdown, stopwatch; tray tooltip; alarms
- Focus after Quit via `--reminders-agent`; session log viewer

---

## [0.5.0] — 2026-10-22

Insight, organization, and background reminders.

### Added

- Tags & categories (YAML frontmatter), filter chips, rename/merge
- Insight charts and note force-graph
- Task inbox, Upcoming strip, jump-to-task-line
- Soft delete / trash; duplicate note; reveal in Finder
- Tray keep-alive + cross-platform OS scheduler reminders
- Notification prefs (quiet hours, poll interval)

### Changed

- Incremental vault index to avoid full re-read on every refresh

---

## [0.4.0] — 2026-10-15

Sync maturity and media library.

### Added

- GitHub Device Flow OAuth sync; create private repo; Sync panel
- Auto-sync on save (coalesced); sync outcome summary; conflict guidance
- Selective sync / ignore extras UI
- Media library (browse, import, delete, embed); safer delete warnings
- Portable vault zip export; git author identity in Settings

### Fixed

- Gentler messaging when pull-rebase cannot auto-resolve

---

## [0.3.0] — 2026-10-08

Editor power features and markdown UX.

### Added

- Full-text search (`⌘⇧F`) with `#tag` / `is:task` / `due:` operators
- Quick open (`⌘P`); keyboard cheatsheet (`⌘K` outside editor)
- Format helpers (bold / italic / link / list); find/replace
- Heading outline / TOC; backlinks side rail
- Split view + scroll sync; persist edit/split/preview mode
- Clickable `[[wiki]]` with create-missing flow
- Note templates; disk-change conflict prompt
- `tmn-script` / `tmn-three` sandboxed runnable fences

---

## [0.2.0] — 2026-10-01

Core vault shell and checklist tasks.

### Added

- Local markdown vault (Tauri 2 + React); folder tree; drag-to-move
- Interactive GFM checklists; `@due(YYYY-MM-DD)` markers
- In-session due notifications; MRU vaults / Switch vault
- Native in-app dialogs; multi-platform window chrome baseline

---

## [0.1.0] — 2026-09-24

### Added

- Project bootstrap: Tauri 2 + React + Vite app shell
- Open/create vault, read/write notes, basic sidebar list
- Early branding as **Forget me not(e)**

---

## Upgrade notes (1.x)

1. Optional: Settings → **Assist** → Download Assist model (first chat / summarize); pick size/backend in the catalog (1.3+).
2. Optional: Settings → Voice commands → Download Needle runtime (for `⌘⇧K`).
3. Whisper models download on first dictate if missing; choose tiny/base/small in Settings (1.4+).
4. Optional: Settings → Vault → local backups folder / S3 remote media / publish static site (1.4–1.5).
5. Rebuild installers after icon or version bumps so Dock/Finder pick up `icon.icns` and the new semver.
