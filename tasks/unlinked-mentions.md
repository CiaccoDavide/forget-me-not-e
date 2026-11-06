# Unlinked mentions

**Status:** shipped (1.20.0)  
**Priority:** P2  
**Size:** M  
**Category:** Graph & navigation  
**Bundle:** Knowledge graph  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Find places that talk about this note without [[wiki]].

## Surface

Backlinks rail: Unlinked mentions; one-click wrap as [[Note]] with confirm.

## Non-goals

- Embeddings
- Auto-link whole vault

## Reuse in codebase

- search corpus / incremental index
- backlinks rail
- history snapshots

## Plan

1. Scanner: title/stem matches excluding self, code fences, existing wiki spans.
2. Rail UI with snippet + note path; min token length filter.
3. Wrap action: edit other file, confirm, save; rely on note history for undo.

## Acceptance criteria

- [x] False positives filterable.
- [x] Edit confirm required.
- [x] Perf acceptable via corpus not full re-read each keystroke.

## Test plan

- [x] Pure scanner (`src/meta/unlinkedMentions.ts`) with fence exclusion.
- [ ] Manual: plain Title in other note → wrap.

## Risks & open questions

- Short titles (AI, Go) — enforce min length / whole-word.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
