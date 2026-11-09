# ADR-0003: App meta under `.forgetmenote/`

## Status

Accepted

## Context

The app needs durable settings, boards, Assist threads, SRS progress, trash, and history without polluting user notes or requiring a separate database product.

## Decision

Vault-relative **`.forgetmenote/`** holds app-owned JSON/JSONL (and related dirs). It is gitignored / excluded from normal sync staging. Machine-global caches (models, app config) may live under `~/.forgetmenote-app/` instead.

Examples: `settings.json`, `boards/`, `srs.json`, `assist/` (threads, `current.json`, `actions.jsonl`), `assist-memory/`, `assist-recipes.json`, `history/`, `trash/`, `sessions.jsonl`.

## Consequences

- New vault-scoped features should add files under `.forgetmenote/` via Rust vault helpers, not invent a second meta root.  
- Import/export of the vault should treat this dir as app state (optional to back up; not user prose).  
- Legacy `.takemenote/` migrates to `.forgetmenote/` via `migrate_vault_meta` (`src-tauri/src/vault/fs.rs`), called from vault init and from each meta read/write path (settings, sessions, Assist, SRS, …), not only on open. Likewise `~/.takemenote-app/` migrates to `~/.forgetmenote-app/` (`src-tauri/src/github/auth.rs`).
- Exclusion from sync is via the managed `.gitignore` line `.forgetmenote/`; if the folder was committed before that line existed, git keeps tracking it until it's removed from the index.
- `~/.forgetmenote-app/` (machine-global) holds: `github-auth.json`, `alarms.json`, `last-vault.txt`, `reminder-dedupe.json`, `models/`, `cactus/`, Assist runtime and app config.
