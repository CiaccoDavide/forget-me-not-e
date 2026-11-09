# ADR-0004: GitHub sync uses pull-rebase; conflicts are explicit

## Status

Accepted

## Context

Multi-device vault sync is GitHub Device Flow + vault-as-git-repo. Rebase conflicts used to dump users to “open the folder and use a terminal.”

## Decision

- Sync pipeline (amended for #41): refuse while a rebase is in progress, paths are unmerged, or HEAD is detached → stage + commit local work → `git pull --rebase` (no autostash) → push. Unknown pull errors stop the sync; only an empty/new remote branch skips the pull.  
- Conflicts surface as `SYNC_CONFLICT:…` and the **Conflict timeline** on Sync (Ours / Theirs / Open / Open both / Copy path; Continue / Abort rebase).  
- **Never silent merge.** Optional non-overlapping markdown merge is confirm-gated; binaries get open/copy only.

## Consequences

- Committing before the pull means local edits are never stashed; a conflict is a normal rebase of the sync commit, shown in the Conflict timeline. During a rebase, git's "ours" is the remote side and "theirs" is the local commit.  

- New sync backends (non-git) are a separate track; do not weaken rebase conflict UX.  
- Structured conflict helpers live in `src-tauri/src/github/git.rs` + `src/sync/ConflictTimeline.tsx`.  
- Escape hatch (terminal `rebase --continue` / `--abort`) stays documented in Sync help.
