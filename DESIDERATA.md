# Desiderata — future development

Living backlog of features beyond the local-vault MVP. Keep this list updated as ideas land or ship.

**Local-first principles:** the vault (markdown / frontmatter / files) is the source of truth; remotes (GitHub, later S3/FTP/WebDAV) are content transport only — no required cloud AI, calendar SaaS, or speech SaaS for core flows. New “works after Quit” features should be multiplatform (macOS / Windows / Linux), not macOS-only.

Suggested tackle order going forward: **signing/notarization** → non-git sync / offline queue → clipper (if accepted).

## Sync & storage

- [x] **GitHub vault sync** — Device Flow OAuth, vault-as-git-repo, manual Sync (pull/commit/push); `.forgetmenote/` gitignored
- [x] **Auto-sync on save** — optional per-vault toggle; after note `persist`, coalesce ~3s then full GitHub sync (non-blocking)
- [x] **Remote media backends** — upload media via FTP or AWS CLI / S3; keep vault links usable (relative paths and/or URL map) and surface files in a media library
- [x] **Clearer sync outcome** — post-sync summary (pulled / pushed / conflicts) beyond the progress log
- [x] **Gentler conflict UX** — guide users when pull-rebase fails instead of only “resolve manually in the vault folder”
- [x] **Selective sync / ignore patterns** — UI or config for what `git add` stages beyond `.forgetmenote/`
- [ ] **Non-git sync backends** — optional folder sync / WebDAV / cloud folder for users who don’t want GitHub
- [ ] **Offline sync queue** — when GitHub is unreachable, queue commits/pushes and retry with clear status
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
- [x] **Remote media in library** — surface S3/FTP uploads in the library (depends on remote media backends)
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
- [x] **Publish static site (local)** — export vault or folder to static HTML; upload remains user’s S3/FTP
- [x] **Encrypted note blocks** — optional passphrase-encrypted `tmn-lock` fences (PBKDF2 + AES-GCM); unlock in preview; keys never leave device / never persisted
- [ ] **Read-later / web clipper** — deferred; browser extension → local vault only if accepted as a local companion
- [x] **Periodic local backups** — scheduled zip copies to a user-chosen folder while the app runs (Settings → Vault; retain last N)
- [x] **Multi-vault search** — optional search across MRU vaults without opening each (Search panel toggle)

## Platform & polish

- [x] **Multi-platform packaging** — decorated Win/Linux windows; macOS overlay via `tauri.macos.conf.json`; unsigned GitHub Actions release matrix (signing / notarization / stores deferred)
- [x] **Claude-like chrome** — macOS overlay titlebar + drag region; denser sidebar/toolbars; segmented Insight/Library/Sync nav
- [x] **UX declutter Round 1** — Notes-first primary nav + More menu; editor Insert/Note overflow; Settings as single home for session log + vault zip; Trash in footer
- [x] **UX declutter Round 2** — denser sidebar (Sort/Filters menus, slim Upcoming); Format menu + collapsed MetaBar; Focus mode-specific prefs + collapsed alarms; Sync/Settings progressive disclosure
- [x] **UX declutter Round 3** — lucide icons for chrome; two-row vault footer; collapsible Upcoming + inbox badge; icon mode nav + editor view modes
- [x] **UX declutter Round 4** — NoteTree/MetaBar icons; Focus mode segmented; Calendar Today; format Link/List/Due icons; Trash/Media/VaultGate icon actions; empty-state polish
- [ ] **Code signing / notarization** — signed macOS/Windows installers for real distribution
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

Ideas from a post-1.7.0 brainstorm, expanded into task-ready briefs. Still local-first; none replace signing / non-git sync / offline queue / clipper leftovers above.

**Implementation plans:** one markdown plan per item lives in [`tasks/`](./tasks/) (see [`tasks/README.md`](./tasks/README.md) for the index and suggested ship order).

**How to promote:** pick a category or a **bundle** below → open the matching `tasks/*.md` plan → leave unchecked here until shipped (then `[x]` + CHANGELOG). Size: **S** ≤1 day, **M** few days, **L** multi-week / platform surface.

**Suggested bundles**

| Bundle | Items | Why |
| --- | --- | --- |
| Daily start | Morning brief + Inbox note | One ritual surface for capture → review |
| Living queries | `tmn-query` + Project rollup | Vault as dashboard without leaving markdown |
| Knowledge graph | Transclusion + Unlinked mentions + Bidirectional create | Wiki depth without a second graph DB |
| Assist recipes | Recipes + gated Assist actions + Diff-aware rewrite | Safer on-device writing loop |
| Calendar depth | Waiting/defer + Time blocking + Focus↔task | Time system beyond `@due` alone |

---

### Capture & daily rhythm

- [ ] **Morning brief** — **M**  
  **Job:** Open the app and see “what matters today” without hunting Inbox / Calendar / Upcoming.  
  **Surface:** Dedicated main-mode pane (or first-run-of-day modal) fed by the existing vault index — not a cloud digest.  
  **Include:** overdue open tasks; today’s `@event`s; pinned notes; link to yesterday’s + today’s daily notes (create if missing); optional “Suggest 3 priorities” Assist call that **only** proposes markdown the user can Insert (no silent writes).  
  **Prefs:** quiet hours respected for Assist; dismiss-for-today; optional LaunchAgent “open brief” is out of scope.  
  **Done when:** cold open → brief in ≤1s on a mid-size vault index; every row deep-links to note/line; works offline.

- [ ] **Inbox note** — **M**  
  **Job:** Frictionless dump target; filing is a separate deliberate step.  
  **Vault:** default `Inbox.md` at vault root (path override in vault settings); Quick Capture / tray / ⌘⇧N append here when “capture to Inbox” is on (else keep `Capture/…` dated files).  
  **File to…:** select one or more checklist / heading blocks → move to folder, Daily/today, or chosen note (append + optional `[[Inbox]]` backlink); leave a stub or delete from Inbox.  
  **Non-goals:** Gmail-style labels; multi-inbox.  
  **Done when:** capture never asks for a title; filing never loses body text; path is plain markdown.

- [ ] **Context capture** — **S–M**  
  **Job:** Later recall *how* a scrap arrived.  
  **Shape:** on tray / global hotkey capture, write YAML frontmatter when creating/appending: `source: tray|hotkey|clipboard`, `capturedAt: ISO`, optional `frontApp` / window title **only** if OS APIs allow without extra entitlements spam (degrade gracefully).  
  **Privacy:** Settings toggle default off for window title; never upload context off-device.  
  **Done when:** captures remain readable plain `.md`; toggle clearly documented.

- [ ] **Voice → structured** — **M**  
  **Job:** Dictation yields actionable markdown, not only a paragraph blob.  
  **Flow:** after Whisper insert (or audio-note final transcript), optional “Extract…” runs Needle-style local tool pass: propose title, `#tags`, `@due` / `@event` lines; user confirms Insert / Replace selection.  
  **Reuse:** confidence gate + confirm UI from Needle; Whisper stays STT-only.  
  **Non-goals:** always-on post-process; cloud LLM.  
  **Done when:** works with STT language prefs; cancel leaves original transcript untouched.

---

### Graph & navigation

- [ ] **Bidirectional create** — **S**  
  **Job:** New `[[X]]` can become a real two-way link without opening X.  
  **Flow:** Create & open (or create stub) offers checkbox “Also add `[[ThisNote]]` under Backlinks / at end of X”. Append a short section `## Links` or a single wiki line; skip if X already links back.  
  **Done when:** no duplicate backlinks; works for missing→create and existing targets.

- [ ] **Unlinked mentions** — **M**  
  **Job:** Find places that *talk about* this note without `[[wiki]]`.  
  **Surface:** Backlinks rail section “Unlinked mentions” — vault text search for note title / stem (case-fold), exclude code fences and the note itself; one-click wrap selection as `[[Note]]` (edit that other file via confirm).  
  **Perf:** reuse search corpus / incremental index; defer embeddings.  
  **Done when:** false positives are filterable (min length); edit is undoable via normal save/history.

- [ ] **Map modes** — **S–M**  
  **Job:** Insight graph usable on large vaults.  
  **Modes:** All · Tag (chip) · Folder prefix · Open tasks only (notes that contain open checklists) · Wiki-only (ignore tag edges). Persist last mode in app config.  
  **Done when:** filter updates without full layout thrash; empty state explains “no edges”.

- [ ] **Breadcrumb + trail** — **S**  
  **Job:** Navigate history like a browser, not only wiki clicks.  
  **Behavior:** stack of recently opened note paths (cap ~50); ⌘[ / ⌘] (Ctrl on Win/Linux) back/forward; optional crumb of folder path under editor title.  
  **Non-goals:** full macOS swipe; cross-vault trail.  
  **Done when:** trail survives view-mode switches; doesn’t fight CodeMirror undo.

---

### Tasks & calendar depth

- [ ] **Waiting-for / deferred** — **M**  
  **Job:** Park work without lying with `@due`.  
  **Syntax (vault-native):** on checklist lines, `@waiting(Name)` and/or `@defer(YYYY-MM-DD)`; optional time later. Parser feeds TaskInbox filters + Upcoming (defer promotes to “due-ish” on date; waiting is a separate filter).  
  **UX:** Format menu / slash command helpers; Inbox chips Waiting · Deferred · Overdue.  
  **Non-goals:** email chasing; CRM.  
  **Done when:** markers round-trip in markdown; notifications ignore `@waiting` unless also `@due`.

- [ ] **Project rollup** — **M**  
  **Job:** See project health without opening every note.  
  **Surface:** sidebar under a folder or tag chip — open-task count, overdue count, next `@due`; click opens Inbox scoped to that folder/tag. Optional one-line rollup in folder tree badges.  
  **Data:** derive from vault index / tasks scan (no new DB).  
  **Done when:** updates after save; cheap on virtualized tree.

- [ ] **Focus ↔ task** — **S–M**  
  **Job:** Closing a Focus block can close the work item.  
  **Flow:** when countdown/pomodoro was started “on this note” (existing link) *and* cursor/selection was a checklist line (or Focus launch carried `lineIndex`), on complete offer “Mark task done” → toggle `- [x]` and append optional `@focus` session stub.  
  **Prefs:** ask every time / always / never.  
  **Done when:** never auto-completes without pref; works after Quit only for in-session Focus (agent reminder does not mutate vault).

- [ ] **Time blocking** — **M–L**  
  **Job:** Plan the day by dragging time, not typing `@event` by hand.  
  **Surface:** Calendar day/week empty-slot drag → create `@event(YYYY-MM-DD HH:MM-HH:MM Title)` on today’s (or that day’s) daily note; resize/move updates the marker. Snap to 15m.  
  **Reuse:** existing `@event` parser + daily note helpers.  
  **Done when:** drag creates valid markers; conflict with all-day tasks is visual only (no calendar SaaS).

---

### Assist & Needle

- [ ] **Assist actions with confirm** — **L**  
  **Job:** Assist can *propose* vault mutations like Needle, not only chat text.  
  **Shape:** tool schemas subset (create/append note, add checklist/`@due`, open daily); each tool requires explicit confirm UI + confidence; no silent multi-file writes.  
  **Safety:** same allowlist spirit as Needle; disable in Settings; log actions to `.forgetmenote/assist/` optional.  
  **Done when:** “weekly review” recipe can create a note only after confirm; Refuse path is clear.

- [ ] **Note-scoped Assist memory** — **M**  
  **Job:** Sticky facts Assist shouldn’t re-ask every time.  
  **Vault:** prefer frontmatter `assistMemory: |` multiline or sibling `.forgetmenote/assist-memory/<note-hash>.md`; show in Assist rail; user-editable; injected into prompts with clear size cap.  
  **Done when:** memory never syncs as “AI cloud”; deleting the note (or file) clears memory.

- [ ] **Diff-aware rewrite** — **M**  
  **Job:** Grammar / summarize / rewrite never blind-Replace.  
  **UX:** side-by-side or inline diff (added/removed lines); actions Copy · Insert below · Replace · Discard; Replace disabled until user focuses diff.  
  **Done when:** works for selection and whole-note; large diffs stay scrollable.

- [ ] **Offline “second brain” recipes** — **S–M**  
  **Job:** One-click workflows without retyping prompts.  
  **Shape:** Settings / Assist menu presets — shipped defaults (Weekly review, Meeting → actions, ELI5, Critique) + user-defined title+prompt; optional bind to gated tools when Assist actions exist. Store under app config or `.forgetmenote/assist-recipes.json`.  
  **Done when:** recipes work fully offline; export/import as JSON.

---

### Rich content

- [ ] **Embed live query blocks (`tmn-query`)** — **L**  
  **Job:** Dashboards that stay markdown.  
  **Fence:**
  ````markdown
  ```tmn-query
  is:task due:overdue tag:#work
  ```
  ````
  Preview renders a live list from the same query language as Search (`is:task`, `due:`, `#tag`, etc.); click → open note/line; edit mode shows fence source.  
  **Rules:** read-only in preview (no checkbox toggle unless we explicitly wire persist); cap results; sandboxed like other fences (no network).  
  **Done when:** query updates when vault index refreshes; invalid query shows error in-place.

- [ ] **Flashcards from notes** — **M–L**  
  **Job:** Light spaced repetition without Anki lock-in.  
  **Vault:** `tmn-card` fence JSON or `Q::` / `A::` lines; queue state in `.forgetmenote/srs.json` (SM-2-ish). Review mode UI from Library or ⌘ palette.  
  **Non-goals:** shared decks; images OCR.  
  **Done when:** cards are plain text in notes; progress file is optional/gitignorable like other meta.

- [ ] **Readable mode** — **S**  
  **Job:** Long-form reading without chrome noise.  
  **Surface:** preview-only “Readable” toggle — wider measure clamp, softer type scale, hide sidebar/toolbars (complement Zen); print CSS aligned.  
  **Done when:** one key/toggle exit; respects reduced motion / density prefs.

- [ ] **Transclusion** — **M**  
  **Job:** Compose notes by reference.  
  **Syntax:** `![[Note]]` or `![[Note#Heading]]` in preview (and HTML export); resolve via wiki helper; missing → same create affordance as wiki; circular includes depth-capped.  
  **Edit:** source remains the wiki-style link text (no proprietary binary). Nested transclusion depth ≤3.  
  **Done when:** export HTML inlines or links clearly; editor source stays portable to Obsidian-ish vaults.

---

### Vault ops & trust

- [ ] **Conflict timeline** — **L**  
  **Job:** Sync rebase failures become file-level choices.  
  **Surface:** after GitHub sync conflict, list touched paths with Ours / Theirs / Open both / copy path; optional simple merge for non-overlapping markdown (heuristic, never silent).  
  **Reuse:** existing conflict guidance; no rewrite of git model.  
  **Done when:** user can resolve without Terminal for the common single-file case; documented escape hatch for hard merges.

- [ ] **Vault “doctor” auto-fixes** — **S–M**  
  **Job:** Health check becomes actionable.  
  **Actions (confirm each):** create stub notes for broken `[[wiki]]`; reveal orphan media; move orphans to Trash; open duplicate dailies side-by-side. Batch “Fix all stubs” with undo via Trash for deletes only.  
  **Done when:** every destructive action confirms; report refreshes after fixes.

- [ ] **Encryption at rest option** — **L**  
  **Job:** Protect a vault (or folder) on shared machines.  
  **Shape:** passphrase → unlock session; prefer encrypting a vault-adjacent container or folder via existing `tmn-lock` primitives / age-like box — **not** half-encrypting random files mid-edit. Clear UX: locked vault won’t index/sync until unlocked.  
  **Hard requirement:** keys never leave device; sync of ciphertext only if user unlocks-then-syncs plaintext policy is documented.  
  **Non-goals:** collaborative E2E; recovery without passphrase.  
  **Done when:** threat model written in-app; forgotten passphrase = data loss acknowledged.

- [ ] **Plugin-lite hooks** — **L**  
  **Job:** Power users automate without a plugin marketplace.  
  **Shape:** `.forgetmenote/hooks/` scripts (`on-save`, `on-sync`) run in a tight sandbox (no raw FS outside vault, timeout, no network by default) or as declarative JSON rewrite rules first (safer MVP).  
  **MVP preference:** declarative rules before arbitrary JS.  
  **Done when:** failure surfaces in UI; hooks can’t exfiltrate; documented examples.

---

### Platform feel

- [ ] **Space-switcher** — **M**  
  **Job:** Perspectives feel like separate desks.  
  **Upgrade:** each Perspective gets accent color, icon, optional global shortcut; ⌘⌃1..9 switch; indicator in sidebar/header. Switching restores folder expand + filters + mainMode if stored.  
  **Done when:** spaces are vault settings JSON; no cloud profiles.

- [ ] **Zen / typewriter** — **S**  
  **Job:** Distraction-free writing.  
  **Behavior:** hide sidebar, AmbientShader, secondary nav; center editor column; optional typewriter scrolling (caret vertically centered). Shortcut toggle; escape restores.  
  **Compose with:** Readable mode for preview-only.  
  **Done when:** dirty/save/Focus tray still work; doesn’t break split view badly (disable split in Zen or keep source-only).

- [ ] **Widget / Lock Screen glance** — **L**  
  **Job:** Today’s top items outside the main window.  
  **Platform:** start with macOS WidgetKit / best-effort; Windows/Linux later or skip. Data from a tiny local snapshot file the app refreshes (overdue count + next 3 titles) — **no network**.  
  **Done when:** widget fails soft if app hasn’t run; privacy = local only.

- [ ] **Import from Obsidian / Logseq** — **M–L**  
  **Job:** Bring an existing plain-markdown vault into Forget me not(e) conventions.  
  **Importer:** one-shot wizard — map daily note path (`YYYY-MM-DD` → `Daily/`), weekly if present; leave wikilinks as-is when compatible; report unknowns (dataview blocks, embeds). Non-destructive copy into new folder preferred over in-place mutate.  
  **Done when:** dry-run summary; user confirms; README / DESIDERATA link from wizard.

---

**Ship note:** prefer bundles over scattershot singles. First product-facing epic after leftovers is likely **Daily start** or **Living queries**; platform L-items (widgets, encryption, hooks) wait for a deliberate security/distribution pass.

## Out of core (unless optional later)

- Cloud calendars as system of record (Google/Outlook sync)
- Cloud LLM chat / cloud transcription as required features
- Always-on SaaS collaboration (CRDT rooms, shared live cursors)

## Recommended next epic

**Code signing / notarization** for real distribution. Alternates: non-git sync / WebDAV, offline sync queue, or the deferred web clipper. Or promote a brainstorm epic from **Brainstorm — next product layers** above.
