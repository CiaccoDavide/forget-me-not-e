# Diff-aware rewrite

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Grammar / summarize / rewrite never blind-Replace.

## Surface

Inline or split diff; Copy · Insert below · Replace · Discard; Replace gated on review.

## Non-goals

- Word-level semantic merge AI

## Reuse in codebase

- Assist Summarize/Grammar actions
- NoteEditor selection ranges

## Plan

1. Compute line diff (simple LCS) original vs proposal.
2. Diff panel UI in Assist rail.
3. Wire Replace only after panel focused/acknowledged.

## Acceptance criteria

- [ ] Selection and whole-note paths.
- [ ] Large diffs scroll.
- [ ] Discard restores prior proposal state.

## Test plan

- [ ] Manual: grammar on paragraph → diff → replace.
- [ ] Insert below.

## Risks & open questions

- Huge notes — soft-cap diff size with warning.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
