# Glossary

Canonical product vocabulary for Forget me not(e). Prefer these terms in issues, PRs, UI copy keys, and agent output. Avoid the “Avoid” synonyms unless quoting user language.

## Naming

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Forget me not(e)** | Product name in UI, README, window title | “Take me note”, “ForgetMeNote” in prose |
| **`forget-me-note`** | npm package / Rust crate (`forget_me_note_lib`); bundle id `com.davidecondense.forgetmenote` | |
| **`forget-me-not-e`** | GitHub repo name (`CiaccoDavide/forget-me-not-e`) | |
| **`takemenote`** (legacy) | Old name, still in `.takemenote/` + `~/.takemenote-app/` migrations and the LaunchAgent label `com.takemenote.reminders` | Using it for anything new |

## Vault & layout

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Vault** | The open folder of plain `.md` notes (and `media/`, `.forgetmenote/`). Source of truth on disk. | “workspace folder” as the product name; “project” for the whole vault |
| **Daily note** | Note at `Daily/YYYY-MM-DD.md` | Journal file (unless describing Obsidian/Logseq import sources) |
| **Rollover** | Carrying unfinished Daily-note tasks into today under `## Carried over` (Ask / Always / Off; move marks the source with strikethrough + a wiki link, or copy leaves it) | Auto-rescheduling `@due` dates; rolling non-daily notes |
| **Weekly note** | Note at `Weekly/YYYY-Www.md` (ISO week) | |
| **Inbox note** | Configurable capture target (`inboxPath`); **capture** appends timestamped lines to it | Filing on capture |
| **Frontmatter** | YAML header: `tags`, `category`, plus free extra keys | |
| **Tag** vs **category** | Tags are many-per-note (`#tag` / frontmatter `tags`); a note has at most one `category` (frontmatter), filterable in the sidebar | Using them interchangeably |
| **media/** | Vault-relative attachments folder; paste/drop and health checks assume this path | Calling Obsidian `attachments/` the app’s media root after import without rewriting |
| **`.forgetmenote/`** | App-owned meta under the vault (settings, boards, SRS, Assist, history, trash, …); excluded from normal Git sync staging | Storing durable app state only under `~/.forgetmenote-app/` when it belongs in the vault |

## Markers (in note body)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **`@due(...)`** | Due date/datetime on a checklist task: `@due(YYYY-MM-DD[ HH:MM][ every:…])` | Inventing a parallel due syntax |
| **`@event(...)`** | Calendar event: `@event(YYYY-MM-DD[ HH:MM[-HH:MM]][ every:…][ title])` | Frontmatter `events:` (deferred) |
| **Recurrence** | `every:` shorthand on `@due` / `@event`: `day` / `week` / `month` / `year`, intervals (`2week`, `3month`, `10day`), `weekday`, or named days (`mon,thu`) | RRULE |
| **`@focus(...)`** | Focus duration on a task (`25m`, `1h30m`, `90s`), links the task to a Focus session | |
| **`@waiting(...)`** | Waiting-for person/thing on a task | |
| **`@defer(...)`** | Defer-until datetime on a task | |
| **Wiki link** | `[[target]]` / `[[target\|alias]]` / optional `#heading` | Renaming to “wikilink” in UI without matching i18n keys |
| **Transclusion** | `![[Note]]` / `![[Note#Heading]]` embed of note body in preview/export | Treating binary `![[file.png]]` as a first-class image embed without `media/` rewrite |

## Fences (fenced code blocks)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **`tmn-query`** | Live Search query fence → preview results; optional leading option lines `view: list\|table\|count\|tasks`, `columns:`, `sort:`, `group:`, `limit:` pick the presentation (`view: tasks` has working checkboxes); HTML export expands to a static equivalent | “Dataview block” |
| **`tmn-card`** | Flashcard fence: Front, a `---` line, Back; a first line `reverse: true` also asks Back → Front; with no `---`, each `{{answer}}` / `{{answer::hint}}` is a **cloze** deletion (one card each) | `Q::` / `A::` as the MVP format |
| **`tmn-script` / `tmn-three`** | Sandboxed runnable preview canvases | |
| **`tmn-canvas`** | Freehand / sticky board JSON fence | |
| **`tmn-lock`** | Passphrase-encrypted block, PBKDF2 + AES-GCM (unlock in preview only) | |
| **`mermaid`** | Diagram fence rendered inside `MarkdownChunk`, outside the split chain | |

Preview split order (see ADR-0002): **canvas → lock → query → card → script**.

## Surfaces & features

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Command overlay** | Voice / natural-language command surface (`⌘⇧K`, `src/commands/CommandOverlay.tsx`); maps requests to `COMMAND_TOOLS` | Calling the overlay “Needle” or “Assist” |
| **Needle** | The on-device model that powers the Command overlay (“Needle 3”) | Using it as the overlay’s name |
| **Whistle** | Needle’s on-device speech model for voice commands | Confusing with Dictation |
| **Dictation** | On-device Whisper transcription into the note; no cloud STT | “Voice command” |
| **Meeting capture** | Guided on-device flow: record (or Library audio) → Meetings note with embed → timed Whisper transcript → optional Assist summary/actions → confirm before tasks; `[mm:ss]` seeks preview audio | “meeting notes AI”, cloud transcription |
| **Read aloud** | On-device text-to-speech of notes/selections (sherpa-onnx sidecar); never uses OS speech engines or cloud TTS | “Dictation” (speech → text), `speechSynthesis` |
| **Voice** | A downloaded TTS model pack under `~/.forgetmenote-app/models/tts/<id>/` (catalog: `tts-voices.json`) | “speaker” alone (that’s a multi-speaker id inside a Voice) |
| **Assist** | On-device chat rail (`⌘⇧A`) | Calling it “Needle” |
| **Assist engine** | `llama-server` (llama.cpp, GGUF models, default) kept running while in use; **cactus** is the legacy engine kept for people who chose it | “llama-cli” (removed) |
| **Semantic index** | Opt-in, on-device embeddings of a vault's notes (`.forgetmenote/embeddings/`, never synced) so Assist finds notes by meaning; ADR-0014 | “vector DB”, “AI search”, “embeddings sync” |
| **Assist recipe** | Canned offline prompt (summarise, extract tasks, …) in `assist-recipes.json` | |
| **Assist memory** | Note-scoped sidecar under `.forgetmenote/assist-memory/`, size-capped and injected into prompts | |
| **Assist thread** | Saved chat under `.forgetmenote/assist/threads` | |
| **Assist action** | Allowlisted, confirm-gated write from Assist; logged to `assist/actions.jsonl` | Silent auto-apply |
| **Profile** | `.forgetmenote/profile.md`: About me, Interests, Follow, Mute, Tone & language; added to Assist's system prompt and used to rank News. Opt-in learning only *proposes* interests | “user model”, silent personalization |
| **Web snippets** | Opt-in Assist web lookup (`assist_web_enabled`); the only network Assist feature | “Cloud Assist” |
| **Sync** | GitHub vault sync panel (Device Flow, pull-rebase, push) | |
| **Conflict timeline** | File-level Ours / Theirs / Open / Continue·Abort after rebase conflict | “merge UI” / silent auto-resolve |
| **Cloud folder** | Vault inside iCloud Drive / Dropbox / Syncthing / OneDrive / Google Drive; the OS client moves files. Sync shows the provider and its **conflict copies** (Keep original / Use this copy / Keep both) | “cloud sync” (we don't transport anything) |
| **Clipping** | Web page or selection saved as markdown under `Clippings/` (frontmatter `source`, `clipped`; tags `clipping`, `read-later`). Made from Quick capture, ⌘⇧K, News, or the **clip bookmarklet** (`forgetmenote://clip`, always previewed before saving) | “bookmark” (a clipping holds the content) |
| **Flashcard** | One `tmn-card` fence; code lives in `src/cards/`, i18n under `cards.*` | “deck” as the product name |
| **Review** | `mainMode` `review`: due flashcards + SRS grades | |
| **Import wizard** | Settings → Vault: Obsidian/Logseq dry-run copy into the **open** vault | Opening the source folder as the active vault |
| **Perspective** | Saved view: folders, filters, optional `accent` / `icon` / `shortcutSlot` (⌘⌃1–9) / `mainMode`. Type `Perspective` in `src/vault/types.ts` | “desk” (UI copy) and “space” (`spaces.ts`, `space-switcher`, i18n keys) in new docs |
| **Main mode** | Which panel fills the main area (`MainMode` in `Workspace.tsx`): note, brief, insight, library, calendar, focus, sync, settings, trash, board, review, news, weather, relax | “tab”, “page” |
| **Icon rail** | Collapsed sidebar: narrow strip of mode icons (⌘\\ toggles expanded ↔ collapsed); logo + expand at the top, Settings pinned at the bottom | “hidden sidebar”, icon dock |
| **Notes flyout** | Floating panel from the Notes icon on the icon rail: filter, New note, pinned, recent, note tree | “notes popup”, mini sidebar |
| **Brief** | Morning brief mode: overdue tasks, today’s events, pinned notes, daily notes, optional weather strip, Fun fact of the day, On this day / Rediscover; optional Assist priorities (insert-only) | |
| **Weather** | `mainMode` `weather`: detailed Open-Meteo forecast (now / hourly / daily / air quality) for saved places; Morning Brief shows a compact strip for the **primary** place; optional **Weather map** (off until turned on): radar and satellite frames for the past, forecast fields for the next two days, one timeline (ADR-0009) | “meteo” as the only product name |
| **Relax** | `mainMode` `relax`: hub of small offline games (registry in `src/relax/registry.ts`, shared **game frame**) and the Fun fact of the day; stats in `.forgetmenote/relax/stats.json`; optional offer when a Focus break starts | “arcade”, “games mode” |
| **Fun fact of the day** | One curated fact per local day from a bundled offline dataset (`src/funfact/data/`), each stored with the source it was checked against; shown in Relax and on the Brief; same fact all day, no repeats until the list is used up | “trivia”, Assist-generated facts |
| **Insight** | Graph / map modes / activity heatmap / weekly focus stats | |
| **Library** | Media library (local `media/` + remote S3 uploads) | |
| **Calendar** | Month / week / day over `@due` + `@event`; ICS import, agenda export; **time blocking** = drag to create `@event` on the daily note | |
| **Focus** | Pomodoro / countdown / stopwatch / alarms; sessions logged to `.forgetmenote/sessions.jsonl` | |
| **Trash** | Soft-deleted notes in `.forgetmenote/trash/` | |
| **News** | `mainMode` `news`: RSS/Atom/RDF feed reader, off until enabled; feeds + cache in `.forgetmenote/feeds/`; “Save to Inbox” clips an item | “RSS mode” |
| **Note history** | Local snapshots in `.forgetmenote/history/` | Git history |
| **Backlinks** / **Unlinked mentions** | Notes linking here / notes mentioning this title without a wiki link | |
| **Project rollup** | Open / overdue / next-due task counts scoped to a folder or tag | |
| **Vault doctor** | Vault health scan (broken wiki/anchors, media, markers, cards, frontmatter, orphans, case collisions, stale meta, cloud conflicts) with severity grouping and confirm-gated fixes | |
| **Remote media** | Upload media via AWS CLI to S3 (`MediaRemote = "s3-aws-cli"`); no FTP | “FTP media” |
| **Backups** | Periodic local zip copies of the vault to a chosen folder | Sync |
| **Readable mode** / **Zen mode** | Preview-only reading view (⌘⇧R) / chrome-hidden writing (⌘⌥Z) with optional typewriter scroll | |
| **Task board** | Local Trello-like columns under `.forgetmenote/boards/` | |

## Search & SRS

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Search language** | Mini-query: text (unquoted words = one phrase), `"exact phrase"`, `#tag` / `tag:` (several = all), `-word` / `-#tag` / `-path:`, `path:` / `folder:`, `category:`, `modified:7d\|>date\|<date`, `is:task\|event\|open\|done\|waiting\|deferred`, `due:overdue\|soon\|later\|none\|today\|week\|YYYY-MM-DD`, top-level `OR`. Unknown `key:value` is plain text. Same syntax in the Search panel, Saved searches, `tmn-query` and Needle `search_vault` | Assuming full Dataview; parentheses |
| **SRS / `srs.json`** | Local spaced-repetition state for `tmn-card` ids under `.forgetmenote/srs.json` (ids come from note + front, not position); every grade is also appended to the **review log** `.forgetmenote/reviews.jsonl`, which feeds retention, streak and the new-cards-per-day cap | Anki sync / shared decks |

## Principles (short)

- **Local-first:** core flows must work without cloud AI, SaaS calendars, or required speech SaaS.  
- **Never silent merge** on Git conflicts; user confirms file-level choices.  
- **Issue loop:** one GitHub issue at a time → `[Unreleased]` CHANGELOG line → commit on `main` → issue closed; versions are cut separately (ADR-0006).
