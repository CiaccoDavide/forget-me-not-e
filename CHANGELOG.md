# Changelog

All notable changes to **Forget me not(e)** are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/). Version numbers match `package.json` / `src-tauri/tauri.conf.json`.

## [0.2.0] — 2026-11-06

### Added

- **Local Assist** — on-device chat side rail (`⌘⇧A`); cactus-engine tiny model (LFM2-VL 450M) by default; optional Advanced **llama.cpp / GGUF**; Use web injects search snippets; copyable replies; Assist → Summarize / Grammar with Copy / Insert below / Replace selection
- **Needle Focus + calendar tools** — `start_focus` kinds, pause / resume / reset / add timer; `add_calendar_event` writes `@event(...)` into the daily note
- **Needle export tools** — `export_pdf` / `export_html` / `export_docx` from the command overlay
- **Live listen HUD** — compact near-realtime transcript + meters/spectrogram for dictation and command mic
- **Hold-to-talk** — `⌘L` note dictation; `⌘⇧L` Needle command
- **Multi-timer Focus** — named pomodoro / countdown / stopwatch instances; H:M:S controls, laps, primary tray ownership
- **Needle 3 voice / NL commands** — `⌘⇧K` overlay; Whistle STT + on-device tool-calling; Settings runtime download
- Editor chrome polish — save status pill, More menu placement, shortcuts table modal, non-selectable chrome

### Changed

- Focus delete-last-timer disabled styling; stopwatch shows milliseconds

## [0.1.0] — 2026-10 / early 2026-11

Initial product line through rebrand and core vault MVP.

### Added

- Local markdown vault (Tauri 2 + React), folder tree, soft trash, templates, MRU vaults
- GitHub Device Flow sync, auto-sync on save, sync summary / conflict guidance, selective ignore
- Interactive checklists, `@due` (+ time + recurrence), Upcoming, Task inbox, notifications + tray + cross-platform headless `--reminders-agent`
- Full-text search, Quick open, wiki links, keyboard shortcuts + cheatsheet
- Tags / categories, Insight charts + force graph, incremental index
- Calendar month/week/day, `@event`, ICS import/export, daily / weekly notes
- Focus panel (pomodoro / stopwatch / countdown), session log, alarms, note-linked timers
- On-device Whisper dictation, audio notes + library transcribe, system dictation
- Media library, paste/drop images, export HTML / PDF / DOCX, vault zip
- `tmn-script` / `tmn-three` runnable fences; `tmn-canvas` whiteboard boards
- Light + dark themes, 12 UI locales, multilingual STT language prefs
- Multi-platform unsigned packaging (CI release matrix)
