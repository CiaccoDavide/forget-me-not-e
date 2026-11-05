# Desiderata — future development

Living backlog of features beyond the local-vault MVP. Keep this list updated as ideas land or ship.

Suggested tackle order (high leverage first): search/quick-open → folders → wiki links → shortcuts → recent vaults → then polish slices below.

## Sync & storage

- [x] **GitHub vault sync** — Device Flow OAuth, vault-as-git-repo, manual Sync (pull/commit/push); `.takemenote/` gitignored
- [x] **Auto-sync on save** — optional per-vault toggle; after note `persist`, coalesce ~3s then full GitHub sync (non-blocking)
- [ ] **Remote media backends** — upload media via FTP or AWS CLI / S3; keep vault links usable (relative paths and/or URL map) and surface files in a media library
- [ ] **Clearer sync outcome** — post-sync summary (pulled / pushed / conflicts) beyond the progress log
- [ ] **Gentler conflict UX** — guide users when pull-rebase fails instead of only “resolve manually in the vault folder”
- [ ] **Selective sync / ignore patterns** — UI or config for what `git add` stages beyond `.takemenote/`
- [ ] **Non-git sync backends** — optional folder sync / WebDAV / cloud folder for users who don’t want GitHub

## Notes & editing

- [x] **Interactive checklists** — task lists in notes that toggle on click (GFM `- [ ]` / `- [x]`), persist back to the markdown file
- [x] **Time-sensitive tasks** — due dates via `@due(YYYY-MM-DD)` on checklist items; upcoming strip in the sidebar
- [x] **Expiration notifications (in-session)** — OS notifications for overdue / due-within-24h while the app is open
- [x] **Background notifications (tray)** — close-to-tray keeps the process alive so due-task scans continue; Quit from tray exits fully. Full quit still has no alerts (LaunchAgent / OS-scheduled notifications deferred)
- [x] **Full-text search** — ⌘⇧F vault-wide body search with snippets; jump to match line in the note
- [x] **Quick open (⌘P)** — fuzzy note switcher by title/path
- [ ] **Clickable `[[wiki]]` in preview** — navigate wiki links from preview (already used by Insight graph)
- [ ] **Keyboard shortcut layer** — app-level ⌘N / ⌘S / ⌘F / ⌘⇧F / ⌘K (+ cheatsheet)
- [ ] **Markdown formatting helpers** — bold/link/list shortcuts or a small toolbar
- [ ] **Editor find/replace UI** — expose CodeMirror search beyond defaults
- [ ] **Persist edit / split / preview mode** — remember preferred view across sessions
- [ ] **Split-view scroll sync** — linked scrolling between editor and preview
- [ ] **Heading outline / TOC** — in-note document map for long files
- [ ] **Disk-change conflict prompt** — when watcher fires on the open note: reload or keep editing
- [ ] **Note templates** — configurable starter content beyond `# title`
- [ ] **Native dialogs** — replace `window.prompt` / `window.confirm` for new/rename/delete
- [ ] **LaunchAgent / login-item reminders** — due-task alerts after full Quit (beyond tray)

## Organization & insight

- [x] **Tags & categories management** — YAML frontmatter (`tags`, `category`); sidebar filter chips; rename/merge tags across the vault
- [x] **Charts** — Insight view bars for tags, categories, and open due-task urgency
- [x] **Node-based visualizations** — SVG force graph of notes linked by shared tags and `[[wiki]]` links
- [ ] **Folder tree + move notes** — sidebar tree reflecting vault folders; create folders; move/reparent
- [ ] **Recent vaults + easy switch** — multi-vault picker on the gate; switch without awkward full close
- [ ] **Sort by modified** — use `modifiedMs` in the note list (not only alphabetical)
- [ ] **Duplicate note** — clone a note with a new path
- [ ] **Soft delete / trash** — recoverable delete instead of immediate `remove_file`
- [ ] **Reveal in Finder / open vault folder** — shell integration from the app
- [ ] **Task inbox** — all open tasks (not only dated) with filters
- [ ] **Jump to task line** — Upcoming opens the checklist line, not only the note
- [ ] **Due-date picker / `@due` helper** — avoid typo-prone free text
- [ ] **Notification prefs** — quiet hours, poll interval, permission nudge in UI
- [ ] **Scoped / unified search** — tags + text + tasks in one query language
- [ ] **Incremental vault index** — avoid full re-read of every note on each refresh

## Rich & runnable content

- [x] **Scripted notes** — `tmn-script` / `tmn-three` fences run in sandboxed preview iframes (`allow-scripts` only); `tmn-three` loads Three.js from unpkg (network)
- [x] **Media library** — browse/search vault `media/`, import/delete, insert embeds into the active note (local)
- [ ] **Remote media in library** — surface S3/FTP uploads in the library (depends on remote media backends)
- [ ] **Non-image attachments** — PDF and other files in library / paste path
- [ ] **Safer media delete** — warn when embeds still reference the file
- [ ] **Media library performance** — lazy thumbnails / pagination for large vaults
- [ ] **Export note (HTML / PDF)** — print-friendly or file export from preview
- [ ] **Portable vault zip** — export vault minus `.git` / meta for backup or handoff

## Platform & polish

- [x] **Multi-platform packaging** — decorated Win/Linux windows; macOS overlay via `tauri.macos.conf.json`; unsigned GitHub Actions release matrix (signing / notarization / stores deferred)
- [x] **Claude-like chrome** — macOS overlay titlebar + drag region; denser sidebar/toolbars; segmented Insight/Library/Sync nav
- [ ] **Code signing / notarization** — signed macOS/Windows installers for real distribution
- [ ] **Dedicated Settings view** — editor prefs, git identity, notifications, sync/tray (today scattered under Sync)
- [ ] **Editor prefs** — font size, tab width, save debounce, default view mode
- [ ] **Light theme** — user preference beyond the single dark token set
- [ ] **Reduced motion** — respect `prefers-reduced-motion` for AmbientShader
- [ ] **Accessibility pass** — labels, focus management, accessible dialogs
- [ ] **Virtualized note list** — scale to thousands of notes
- [ ] **Preview debounce** — avoid re-running the full markdown pipeline every keystroke
