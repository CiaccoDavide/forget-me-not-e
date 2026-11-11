# ADR-0012: Android sync via in-process libgit2 (`git2`)

## Status

Accepted (#142). Parent: #135. Depends on ADR-0004, ADR-0010, ADR-0011.

## Context

Desktop Sync shells out to system `git` (`github/git.rs`). Android has no `git` binary. ADR-0004 requires **pull --rebase** and an explicit Conflict timeline — never a silent merge.

Options researched on #142 (2026-11):

| | `git2` (libgit2) | `gitoxide` (`gix`) | GitHub REST / Git Data API |
| --- | --- | --- | --- |
| Push | yes | **no** (incomplete) | yes (GitHub-only) |
| Rebase / conflict index | yes (libgit2 rebase API) | **no** | must reimplement |
| Android cross-compile | feasible with vendored libgit2 (+ TLS) | easy (pure Rust) | n/a |
| Licence | GPLv2 with linking exception | Apache-2.0 / MIT | n/a |

`gix` still marks **push** and **rebase** incomplete upstream — not viable for ADR-0004. REST-only would fork conflict UX and lock Sync to GitHub.

## Decision

1. `SyncBackend` (`src-tauri/src/sync/`) with:
   - **`CliGit`** — system-git path (desktop default).
   - **`LibGit`** — in-process `git2` + vendored libgit2 (Android default).
2. Mobile capability `gitSync` is **on**.
3. GitHub Device Flow auth remains; Android Keystore-backed token storage is a follow-up (manual / later hardening).

## Consequences

- Desktop behaviour unchanged; commands go through `default_backend()`.
- APK size grows with vendored libgit2.
- TLS/CA behaviour on OEM devices needs a device smoke test after first signed build.
- Revisit `gix` only if upstream completes push **and** rebase with conflict-index parity.
