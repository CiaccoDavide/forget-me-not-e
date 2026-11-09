# ADR-0004: GitHub sync uses pull-rebase; conflicts are explicit

## Status

Accepted

## Context

Multi-device vault sync is GitHub Device Flow + vault-as-git-repo. Rebase conflicts used to dump users to “open the folder and use a terminal.”

## Decision

- Sync pipeline: `git pull --rebase --autostash` then stage/commit/push.  
- Conflicts surface as `SYNC_CONFLICT:…` and the **Conflict timeline** on Sync (Ours / Theirs / Open / Open both / Copy path; Continue / Abort rebase).  
- **Never silent merge.** Optional non-overlapping markdown merge is confirm-gated; binaries get open/copy only.

## Consequences

- New sync backends (non-git) are a separate track; do not weaken rebase conflict UX.  
- Structured conflict helpers live in `src-tauri/src/github/git.rs` + `src/sync/ConflictTimeline.tsx`.  
- Escape hatch (terminal `rebase --continue` / `--abort`) stays documented in Sync help.
