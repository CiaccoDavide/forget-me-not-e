# Desiderata — future development

Vision and brainstorm for features beyond the local-vault MVP. **Actionable work lives in [GitHub Issues](https://github.com/CiaccoDavide/forget-me-not-e/issues)** (ADR-0006); checkboxes here are a high-level map and link to their issue.

**Local-first principles:** the vault (markdown / frontmatter / files) is the source of truth; remotes (GitHub, later WebDAV / other transports) are content transport only — no required cloud AI, calendar SaaS, or speech SaaS for core flows. New “works after Quit” features should be multiplatform (macOS / Windows / Linux), not macOS-only.

Two tracks: **product P3+** (see Brainstorm and [open issues](https://github.com/CiaccoDavide/forget-me-not-e/issues); P2 cleared at 1.24) and **distribution leftovers**: signing/notarization → non-git sync / offline queue → clipper (if accepted).

## Sync & storage

- [x] **GitHub vault sync** — Device Flow OAuth, vault-as-git-repo, manual Sync (pull/commit/push); `.forgetmenote/` gitignored
- [x] **Auto-sync on save** — optional per-vault toggle; after note `persist`, coalesce ~3s then full GitHub sync (non-blocking)
- [x] **Remote media backends** — upload media via AWS CLI / S3 (FTP not implemented); keep vault links usable (relative paths and/or URL map) and surface files in a media library
- [x] **Clearer sync outcome** — post-sync summary (pulled / pushed / conflicts) beyond the progress log
- [x] **Gentler conflict UX** — guide users when pull-rebase fails instead of only “resolve manually in the vault folder”
- [x] **Selective sync / ignore patterns** — UI or config for what `git add` stages beyond `.forgetmenote/`
- [x] **Non-git sync backends** — optional folder sync / WebDAV / cloud folder for users who don’t want GitHub ([#31](https://github.com/CiaccoDavide/forget-me-not-e/issues/31)) — **1.36.0**
- [x] **Offline sync queue** — when GitHub is unreachable, queue commits/pushes and retry with clear status ([#32](https://github.com/CiaccoDavide/forget-me-not-e/issues/32)) — **1.36.0**
- [x] **Vault health check** — Settings → Vault: broken wiki targets, orphan media, duplicate daily notes

## Notes & editing

- [x] **Interactive checklists** — task lists in notes that toggle on click (GFM `- [ ]` / `- [x]`), persist back to the markdown file
- [x] **Time-sensitive tasks** — due dates via `@due(YYYY-MM-DD)` on checklist items; upcoming strip in the sidebar
- [x] **Expiration notifications (in-session)** — OS notifications for overdue / due-within-24h while the app is open
- [x] **Background notifications (tray)** — close-to-tray keeps the process alive so due-task scans continue; Quit from tray exits fully; headless OS scheduler covers alerts after full Quit
- [x] **Full-text search** — ⌘⇧F vault-wide body search with snippets; `#tag` / `is:task` / `is:event` / `due:`; jump to match line
- [x] **Quick open (⌘P)** — fuzzy note switcher by title/path
- [x] **Clickable `[[wiki]]` in preview** — resolve with graph helper; open note on click; missing → Create & open (confirm; vault template)
- [x] **Keyboard shortcut layer** — ⌘N / ⌘S / ⌘F / ⌘P / ⌘⇧F / ⌘K (+ cheatsheet overlay; Ctrl on Win/Linux)
- [x] **Markdown formatting helpers** — ⌘B / ⌘I / ⌘K (in editor) / ⌘⇧8 + compact B/I/Link/List toolbar
- [x] **Editor find/replace UI** — expose CodeMirror search beyond defaults
- [x] **Persist edit / split / preview mode** — remember preferred view across sessions
- [x] **Split-view scroll sync** — linked scrolling between editor and preview
- [x] **Heading outline / TOC** — in-note document map for long files
- [x] **Disk-change conflict prompt** — when watcher fires on the open note: reload or keep editing
- [x] **Note templates** — configurable starter content beyond `# title`
- [x] **Native dialogs** — in-app prompt/confirm overlays for note/folder/tag/media flows
- [x] **LaunchAgent / login-item reminders** — due-task alerts after full Quit (beyond tray)
- [x] **Multiple note templates** — named templates (meeting, daily stub, project) pickable on create / Needle
- [x] **Pinned notes** — pin to sidebar top (VaultGate favorites later)
- [x] **Note version history (local)** — lightweight snapshots under `.forgetmenote/history/`
- [x] **Table editing helpers** — insert / align GFM tables from the Format menu
- [x] **Callouts / admonitions** — preview-styled `> [!note]` / tip / warn blocks
- [x] **Slash commands in editor** — type `/` for due, event, focus, template, Assist summarize

## Organization & insight

- [x] **Tags & categories management** — YAML frontmatter (`tags`, `category`); sidebar filter chips; rename/merge tags across the vault
- [x] **Charts** — Insight view bars for tags, categories, and open due-task urgency
- [x] **Node-based visualizations** — SVG force graph of notes linked by shared tags and `[[wiki]]` links
- [x] **Folder tree + move notes** — sidebar tree; create folders; drag-drop reparent via `rename_note`
- [x] **Recent vaults + easy switch** — MRU list on VaultGate; Switch overlay in workspace (no welcome-screen detour)
- [x] **Sort by modified** — use `modifiedMs` in the note list (not only alphabetical)
- [x] **Duplicate note** — clone a note with a new path
- [x] **Soft delete / trash** — recoverable delete instead of immediate `remove_file`
- [x] **Reveal in Finder / open vault folder** — shell integration from the app
- [x] **Task inbox** — all open tasks (not only dated) with filters
- [x] **Jump to task line** — Upcoming opens the checklist line, not only the note
- [x] **Due-date picker / `@due` helper** — avoid typo-prone free text
- [x] **Notification prefs** — quiet hours, poll interval, permission nudge in UI
- [x] **Scoped / unified search** — tags + text + tasks in one query language
- [x] **Incremental vault index** — avoid full re-read of every note on each refresh
- [x] **Saved searches** — named query presets in the sidebar (e.g. “overdue work”)
- [x] **Workspaces / perspectives** — filter set + open folders remembered as a named layout
- [x] **Heatmap / streak Insight** — daily-note or focus-session activity calendar
- [x] **Related notes suggestions** — tag/wiki proximity in the editor side rail (embeddings deferred to Assist RAG)

## Rich & runnable content

- [x] **Scripted notes** — `tmn-script` / `tmn-three` fences run in sandboxed preview iframes (`allow-scripts` only); `tmn-three` loads Three.js from unpkg (network)
- [x] **Media library** — browse/search vault `media/`, import/delete, insert embeds into the active note (local)
- [x] **Remote media in library** — surface S3 uploads in the library (depends on remote media backends)
- [x] **Non-image attachments** — PDF and other files in library / paste path
- [x] **Safer media delete** — warn when embeds still reference the file
- [x] **Media library performance** — lazy thumbnails / pagination for large vaults
- [x] **Export note (HTML / PDF / DOCX)** — HTML file, print-to-PDF, and DOCX Save from Note menu
- [x] **Portable vault zip** — export vault minus `.git` / meta for backup or handoff
- [x] **Math / diagrams in preview** — KaTeX + Mermaid fences in preview and HTML export
- [x] **PDF annotation notes** — PDF pane beside note via frontmatter `pdf:` (annotations stay markdown)
- [x] **Batch export** — folder / tag / all → zip of standalone HTML
- [x] **Video embeds** — local `media/` video (`mp4`/`webm`/`mov`) plays in preview; YouTube / Vimeo / Loom links upgrade to iframes (markdown stays plain links)

## Time & calendar

Vault-derived calendar; no cloud calendar as system of record.

- [x] **Vault calendar view** — month/week/day UI over dated checklist items (and later events); click opens note/task line
- [x] **Due date + time** — extend `@due(YYYY-MM-DD)` with optional time (`@due(YYYY-MM-DD HH:MM)` or ISO); Upcoming / Inbox / notifications honor time-of-day
- [x] **Inline events** — light `@event(...)` for meetings/blocks that are not tasks (frontmatter `events:` deferred)
- [x] **Week / day calendar views** — Month | Week | Day over dated tasks and `@event` items
- [x] **Recurrence (local)** — shorthand `@due(... every:day|week|month)`; expand in Calendar/Upcoming; advance on complete; Format → Repeat
- [x] **ICS import/export** — Calendar Export/Import ICS (VEVENT/VTODO); simple `FREQ=DAILY|WEEKLY|MONTHLY` ↔ `every:*`; import → `Calendar/Imported-*.md`
- [x] **Daily notes** — `Daily/YYYY-MM-DD.md` open-or-create from calendar + ⌘⇧D (today); uses vault note template
- [x] **Weekly notes** — `Weekly/YYYY-Www.md` (ISO week); calendar week control + ⌘⇧W
- [x] **Needle edit/delete calendar events** — update or remove existing `@event` markers via NL
- [x] **Agenda / timeline print** — day or week agenda export (HTML/PDF)
- [x] **Natural-language dates in editor** — “tomorrow 3pm” → `@due` / `@event` helper (local parsing)

## Focus & timers

Local UI + OS notifications / tray; prefs in app config.

- [x] **Focus panel** — pomodoro (work/break cycles), stopwatch, countdown; tray tooltip countdown while running; OS notification on complete
- [x] **Session log** — optional append to `.forgetmenote/sessions.jsonl` + Settings recent-sessions viewer
- [x] **Focus after Quit** — persist phase end; headless `--reminders-agent` fires “Focus complete”
- [x] **Notification → open note** — in-app task notification click opens note/line (desktop best-effort)
- [x] **Alarms / one-shot reminders** — app-global `alarms.json`; in-app + quiet hours; after-Quit via OS scheduler (LaunchAgent / Task Scheduler / systemd)
- [x] **Link timers to notes** — “start 25m on this note” / `@focus(25m)` helper that opens Focus panel
- [x] **Multi-timer Focus** — several named instances (pomodoro / countdown / stopwatch); one primary owns tray + `focus-end` after-Quit
- [x] **Custom H:M:S + presets** — per-timer durations, ±1m nudges, quick presets; stopwatch laps/splits; pomodoro skip phase / cycle count
- [x] **Focus sounds / ambient beds** — Web Audio start/end chimes + optional ambient; muteable in Settings → Background (quiet hours respected)
- [x] **Needle control of named non-primary timers** — pause/resume/reset by timer `label`; `add_focus_timer` accepts label
- [x] **Focus stats in Insight** — weekly focus minutes from `sessions.jsonl` (last 12 ISO weeks)

## Capture & voice

OS-first; never require cloud STT.

- [x] **Dictation into editor** — Insert → Dictate (on-device)… (whisper.cpp sidecar + local `ggml-base.en` / multilingual `ggml-base`, Settings language en|it|auto) and System dictation… (OS voice typing; Win+H best-effort); no cloud STT
- [x] **Quick capture** — tray menu + ⌘⇧N; clipboard (or snippet prompt) → `Capture/…` using vault note template
- [x] **Audio notes** — Insert / Library capture overlay (meters + spectrogram); save WAV to `media/`; optional live + final on-device Whisper; library Transcribe for wav/mp3/ogg/flac; playback in library/preview
- [x] **Screenshot / paste image polish** — focused paste/drop → `media/` with MIME→ext + alt; library insert shares helper
- [x] **Voice / NL commands** — ⌘⇧K overlay (type or mic); on-device Whistle STT + Needle 3 tool-calling; high-confidence vault actions (create/open note, daily/weekly, capture, search, modes, focus start/pause/resume/reset/add timer, calendar `@event` on daily note, sync, export PDF/HTML/DOCX); Settings download runtime; Whisper stays for note dictation
- [x] **Live listen HUD** — compact near-realtime transcript + meters/spectrogram for note dictation and command mic
- [x] **Hold-to-talk** — ⌘L note dictation (release inserts); ⌘⇧L Needle command (release runs / confirms via confidence gate)
- [x] **Local Assist chat** — side rail (⌘⇧A); cactus-engine tiny model (LFM2-VL 450M) by default; optional Advanced llama.cpp/GGUF; Use web injects search snippets; copyable replies; Assist → Summarize / Grammar with Copy / Insert below / Replace
- [x] **Assist streaming tokens** — live token UI instead of wait-for-complete
- [x] **Assist model catalog** — pick among more cactus / GGUF tiny models in Settings (phone-scale first)
- [x] **Assist vault RAG (local)** — retrieve relevant note chunks into the prompt (keyword retrieval over vault index; embeddings deferred)
- [x] **Assist conversation persistence** — optional save threads under `.forgetmenote/assist/`
- [x] **More Whisper languages / model sizes** — tiny / small / larger ggml; broader STT locale set
- [x] **Global quick-capture hotkey** — OS-level shortcut that works while the app is hidden to tray

## Appearance & theming

Settings-selectable look; keep semantic CSS variables so chrome stays coherent.

- [x] **Light theme** — warm paper vault surfaces; semantic tokens (sidebar/editor/hover/scrim); no dark-glass leftovers
- [x] **Dark theme** — default dark vault chrome
- [x] **Theme + palette presets** — curated sets beyond light/dark (midnight, forest, chalk, high-contrast); each maps accent / bg / panel / muted / line
- [x] **Editor / UI font picker** — Settings choose UI font + editor mono/serif/sans stacks (Geist + system fonts)
- [x] **Accent color override** — user accent while keeping the selected palette’s neutrals
- [x] **Custom CSS / theme import** — Settings → Appearance: absolute path to a CSS variables file layered on the active theme
- [x] **CodeMirror theme sync** — editor syntax colors follow the active app theme/palette
- [x] **Density / typography scale** — comfortable vs compact chrome; preview line-height (`data-density`)

## Vault-native extras

Still local; remotes only if the user uploads exported bytes.

- [x] **Canvas / whiteboard note type** — `tmn-canvas` fence (JSON); full-pane board with freehand, snap grid, sticky nodes/edges (React Flow)
- [x] **Backlinks panel** — invert indexed `wikiPaths` into a per-note side rail (toolbar toggle next to outline)
- [x] **Publish static site (local)** — export vault or folder to static HTML; upload remains user’s (e.g. S3)
- [x] **Encrypted note blocks** — optional passphrase-encrypted `tmn-lock` fences (PBKDF2 + AES-GCM); unlock in preview; keys never leave device / never persisted
- [x] **Read-later / web clipper** — deferred; browser extension → local vault only if accepted as a local companion ([#33](https://github.com/CiaccoDavide/forget-me-not-e/issues/33)) — **1.36.0**
- [x] **Periodic local backups** — scheduled zip copies to a user-chosen folder while the app runs (Settings → Vault; retain last N)
- [x] **Multi-vault search** — optional search across MRU vaults without opening each (Search panel toggle)

## Platform & polish

- [x] **Multi-platform packaging** — decorated Win/Linux windows; macOS overlay via `tauri.macos.conf.json`; unsigned GitHub Actions release matrix (signing / notarization / stores deferred)
- [x] **Claude-like chrome** — macOS overlay titlebar + drag region; denser sidebar/toolbars; segmented Insight/Library/Sync nav
- [x] **UX declutter Round 1** — Notes-first primary nav + More menu; editor Insert/Note overflow; Settings as single home for session log + vault zip; Trash in footer
- [x] **UX declutter Round 2** — denser sidebar (Sort/Filters menus, slim Upcoming); Format menu + collapsed MetaBar; Focus mode-specific prefs + collapsed alarms; Sync/Settings progressive disclosure
- [x] **UX declutter Round 3** — lucide icons for chrome; two-row vault footer; collapsible Upcoming + inbox badge; icon mode nav + editor view modes
- [x] **UX declutter Round 4** — NoteTree/MetaBar icons; Focus mode segmented; Calendar Today; format Link/List/Due icons; Trash/Media/VaultGate icon actions; empty-state polish
- [ ] **Code signing / notarization** — signed macOS/Windows installers for real distribution ([#34](https://github.com/CiaccoDavide/forget-me-not-e/issues/34))
- [x] **Dedicated Settings view** — editor prefs, notifications, tray/LaunchAgent, focus session log viewer, vault export, git author
- [x] **Editor prefs** — font size, tab width, save debounce, default view mode
- [x] **Git author identity** — Settings name/email → local repo `user.name` / `user.email` on sync commit
- [x] **Event Format controls** — date + time + title parity with Due (no chained prompts)
- [x] **Reduced motion** — respect `prefers-reduced-motion` for AmbientShader
- [x] **Accessibility pass** — labels, focus management, accessible dialogs
- [x] **Virtualized note list** — flatten expanded tree + `@tanstack/react-virtual` windowing in sidebar NoteTree
- [x] **Preview debounce** — avoid re-running the full markdown pipeline every keystroke
- [x] **Cross-platform headless reminders** — same `--reminders-agent` binary; macOS LaunchAgent + Windows Task Scheduler + Linux systemd user timer; alarms + `@due` + focus-end
- [x] **App version + changelog** — semver **1.0.0** in package/Tauri; detailed [CHANGELOG.md](./CHANGELOG.md); version visible in Settings
- [x] **In-app What’s New** — first launch after upgrade shows changelog highlights (`lastSeenVersion`)
- [x] **Update checker** — optional Settings check of GitHub Releases (`owner/repo`; no background telemetry)
- [x] **Spellcheck** — editor CodeMirror spellcheck toggle in Settings (OS dictionary)
- [x] **Tablet / touch layout** — larger hit targets when `pointer: coarse`
- [x] **Windows / Linux tray parity polish** — tray tooltip shows overdue count (Focus still owns countdown tooltip while running)

## Brainstorm — next product layers

Post-1.7.0 brainstorm briefs. **Daily start, Calendar depth (except time blocking), and most of Knowledge graph shipped through 1.20.0.** Remaining plans: [open issues](https://github.com/CiaccoDavide/forget-me-not-e/issues). Still local-first; none replace signing / non-git sync / offline queue / clipper leftovers above.

Size: **S** ≤1 day · **M** few days · **L** multi-week. Leave unchecked until shipped (`[x]` + CHANGELOG + close the GitHub issue).

**Remaining bundles**

| Bundle | Open items | Shipped already |
| --- | --- | --- |
| Knowledge graph | — | Bidirectional, Unlinked, Map modes, Breadcrumb, Transclusion |
| Assist recipes | Assist actions with confirm | Recipes 1.12 · Diff-aware 1.22 · Memory 1.23 |
| Living queries | `tmn-query` **1.29** | Project rollup 1.16 |
| Calendar depth | — | Waiting/defer, Focus↔task, Time blocking 1.26 |
| Boards | Task board | — |
| Desks | — | Perspectives + Space-switcher 1.24 |

---

### Capture & daily rhythm — shipped

- [x] **Morning brief** · **Inbox note** · **Context capture** (1.8.0) — [#3](https://github.com/CiaccoDavide/forget-me-not-e/issues/3) · [#2](https://github.com/CiaccoDavide/forget-me-not-e/issues/2) · [#1](https://github.com/CiaccoDavide/forget-me-not-e/issues/1)
- [x] **Voice → structured** (1.15.0)

---

### Graph & navigation

**Shipped:** Bidirectional create (1.10) · Breadcrumb + trail (1.18) · Map modes (1.19) · Unlinked mentions (1.20) · Transclusion (1.21)

- [x] **Transclusion** — **M** (shipped **1.21.0**) — `![[Note]]` / `![[Note#Heading]]` in preview + HTML export; depth ≤3; cycle stub; missing → wiki create ([#16](https://github.com/CiaccoDavide/forget-me-not-e/issues/16))

---

### Tasks & calendar depth

**Shipped:** Waiting-for / deferred (1.9) · Project rollup (1.16) · Focus ↔ task (1.17) · Time blocking (1.26) · Task board (1.27)

- [x] **Time blocking** — **M–L** (P3) — Calendar day (then week) drag → `@event` on daily note; 15m snap; visual overlap only ([#21](https://github.com/CiaccoDavide/forget-me-not-e/issues/21)) — **1.26.0**
- [x] **Task board** — **L** (P3) — local Trello-like columns/cards; cards ↔ notes / checklist tasks / `@due` + Calendar; vault-persisted ([#22](https://github.com/CiaccoDavide/forget-me-not-e/issues/22)) — **1.27.0**. *Later:* read-only Trello/Jira mirrors with deep links (no write-back)

---

### Assist & Needle

**Shipped:** Offline second-brain recipes (1.12) · Diff-aware rewrite (1.22) · Note-scoped Assist memory (1.23) · Assist actions (1.28)

- [x] **Diff-aware rewrite** — **M** (shipped **1.22.0**) — line diff before Replace; Copy · Insert · Replace · Discard; gate Replace on review ([#17](https://github.com/CiaccoDavide/forget-me-not-e/issues/17))
- [x] **Note-scoped Assist memory** — **M** (shipped **1.23.0**) — sidecar `.forgetmenote/assist-memory/…`; rail editor; size-capped prompt inject ([#18](https://github.com/CiaccoDavide/forget-me-not-e/issues/18))
- [x] **Assist actions with confirm** — **L** (P3) — after diff trust; Needle-parity allowlist + confirm; Settings off by default ([#23](https://github.com/CiaccoDavide/forget-me-not-e/issues/23)) — **1.28.0**

---

### Rich content

**Shipped:** Readable mode (1.11) · tmn-query (1.29) · Flashcards (1.31)

- [x] **Transclusion** — see Graph (1.21.0)
- [x] **Embed live query blocks (`tmn-query`)** — **L** (P3) — Search query fence → live preview list; export static snapshot ([#24](https://github.com/CiaccoDavide/forget-me-not-e/issues/24)) — **1.29.0**
- [x] **Flashcards from notes** — **M–L** (P3) — `tmn-card` fence + local SRS; optional loop ([#26](https://github.com/CiaccoDavide/forget-me-not-e/issues/26)) — **1.31.0**

---

### Vault ops & trust

**Shipped:** Vault doctor auto-fixes (1.13) · Conflict timeline (1.32)

- [x] **Conflict timeline** — **L** (P3) — post-rebase Ours / Theirs / Open both; never silent merge ([#27](https://github.com/CiaccoDavide/forget-me-not-e/issues/27)) — **1.32.0**
- [ ] **Encryption at rest** — **L** (P4) — passphrase session; whole vault/folder; threat model first ([#28](https://github.com/CiaccoDavide/forget-me-not-e/issues/28))
- [ ] **Plugin-lite hooks** — **L** (P4) — declarative JSON rules only for MVP ([#29](https://github.com/CiaccoDavide/forget-me-not-e/issues/29))

---

### Platform feel

**Shipped:** Zen / typewriter (1.14); Space-switcher (1.24); OpenDyslexic preview (1.25)

- [x] **Space-switcher** — **M** (P2) — accent/icon/⌘⌃1..9 per Perspective; restore folders/filters/mode ([#19](https://github.com/CiaccoDavide/forget-me-not-e/issues/19)) — **1.24.0**
- [x] **OpenDyslexic preview font** — **S** (P3) — Settings choice for markdown preview (local OFL font); editor chrome unchanged ([#20](https://github.com/CiaccoDavide/forget-me-not-e/issues/20)) — **1.25.0**
- [x] **Import from Obsidian / Logseq** — **M–L** (P3) — dry-run wizard; non-destructive copy ([#25](https://github.com/CiaccoDavide/forget-me-not-e/issues/25)) — **1.30.0**
- [ ] **Widget / Lock Screen glance** — **L** (P4) — macOS WidgetKit + local snapshot; packaging spike first ([#30](https://github.com/CiaccoDavide/forget-me-not-e/issues/30))

---

## Out of core (unless optional later)

- Cloud calendars as system of record (Google/Outlook sync)
- Cloud LLM chat / cloud transcription as required features
- Always-on SaaS collaboration (CRDT rooms, shared live cursors)

## Recommended next

**Conflict timeline shipped (1.32.0).** P3 brainstorm queue is clear.  
**Platform leftover (parallel track):** signing / notarization → non-git sync / offline queue → clipper if accepted.  
**Parked:** encryption, hooks, widgets until a deliberate security/distribution pass.
