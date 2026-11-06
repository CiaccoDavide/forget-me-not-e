# Conflict timeline

**Status:** planned  
**Priority:** P3  
**Size:** L  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Sync rebase failures become file-level choices.

## Surface

Post-conflict list: Ours / Theirs / Open both / copy path; optional naive non-overlap merge.

## Non-goals

- Full 3-way merge IDE
- Rewriting git model

## Reuse in codebase

- sync conflict guidance
- github sync
- disk conflict prompt patterns

## Plan

1. Parse conflicted paths from sync error/git status.
2. UI panel with actions calling git checkout --ours/--theirs + write.
3. Open both in editor or external.
4. Document hard-merge escape hatch.

## Acceptance criteria

- [ ] Common single-file case resolvable in-app.
- [ ] Escape hatch documented.
- [ ] Never silent merge.

## Test plan

- [ ] Manual: forced conflict fixture.
- [ ] Ours/Theirs restore.

## Risks & open questions

- Binary files — only offer Open/copy path.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
