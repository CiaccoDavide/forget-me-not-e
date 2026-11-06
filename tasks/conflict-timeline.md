# Conflict timeline

**Status:** shipped **1.32.0**  
**Priority:** P3  
**Size:** L  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Sync rebase failures become file-level choices, not “open Terminal”.

## Surface

After GitHub sync conflict: list touched paths with Ours / Theirs / Open both / copy path; optional simple merge only for non-overlapping markdown (heuristic, never silent).

## Non-goals

- Full 3-way merge IDE
- Rewriting the git model
- Auto-resolving binaries

## Reuse in codebase

- Gentler conflict UX already guides users — extend into actionable panel
- GitHub sync commands / status parsing
- Disk-change conflict prompt patterns (reload vs keep) for “Open both”
- Note history as recovery after bad pick

## Plan

1. Parse conflicted paths from sync error / `git status`.
2. Panel: Ours / Theirs (`checkout --ours/--theirs` + write), Open both, copy path.
3. Optional non-overlap markdown merge behind an extra confirm.
4. Document hard-merge escape hatch in Settings Sync help.

## Acceptance criteria

- [x] Common single-file case resolvable in-app.
- [x] Escape hatch documented.
- [x] Never silent merge; binaries → Open/copy only.

## Test plan

- [x] Unit: non-overlap merge (`src/sync/conflict.selftest.ts`).
- [ ] Manual: forced conflict fixture; Ours/Theirs restore.

## Depends / unlocks

- Independent of product P2; pairs with offline sync queue (DESIDERATA leftover) later.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
