# ADR-0012: Android sync via in-process libgit2 (`git2`)

## Status

Accepted for direction (#142 first lap). Implementation of `LibGit` is a later lap. Parent: #135. Depends on ADR-0004, ADR-0010, ADR-0011.

## Context

Desktop Sync shells out to system `git` (`github/git.rs`). Android has no `git` binary. ADR-0004 requires **pull --rebase** and an explicit Conflict timeline — never a silent merge.

Options researched on #142 (2026-11):

| | `git2` (libgit2) | `gitoxide` (`gix`) | GitHub REST / Git Data API |
| --- | --- | --- | --- |
| Push | yes | **no** (incomplete) | yes (GitHub-only) |
| Rebase / conflict index | yes (libgit2 rebase API) | **no** | must reimplement |
| Android cross-compile | feasible with vendored libgit2 + OpenSSL (known SSL CA caveats) | easy (pure Rust) | n/a |
| Licence | GPLv2 with linking exception | Apache-2.0 / MIT | n/a |

`gix` still marks **push** and **rebase** incomplete in upstream `crate-status.md` / README — not viable for ADR-0004. REST-only would fork conflict UX and lock Sync to GitHub.

## Decision

1. Introduce `SyncBackend` (`src-tauri/src/sync/`) with:
   - **`CliGit`** — current system-git path (desktop default).
   - **`LibGit`** — in-process `git2` for Android (later lap).
   - **`UnavailableBackend`** — Android stub until `LibGit` lands.
2. Prefer **`git2` + vendored libgit2** for `LibGit`. Plan for Android CA trust (system certs / callback) during that lap.
3. Keep GitHub Device Flow auth; token storage on Android Keystore is a follow-up in #142.

## Consequences

- Desktop behaviour unchanged; commands go through `default_backend()`.
- Android Sync UI shows “not available” until `LibGit` ships.
- APK size grows when vendored libgit2/OpenSSL are linked.
- Revisit `gix` only if upstream completes push **and** rebase with conflict-index parity.
