# Diff-aware rewrite

**Status:** shipped (1.22.0)  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Grammar / summarize / rewrite never blind-Replace.

## Surface

Line diff of original vs proposal; Copy · Insert below · Replace · Discard; Replace gated until diff focused.

## Non-goals

- Word-level semantic merge AI
- Auto-apply from recipes

## Reuse in codebase

- [`src/assist/lineDiff.ts`](../src/assist/lineDiff.ts)
- [`src/assist/AssistPanel.tsx`](../src/assist/AssistPanel.tsx)
- NoteEditor `replaceSelection` / `insertBelowSelection`

## Acceptance criteria

- [x] Selection and whole-note (recipe body) originals.
- [x] Large diffs scroll; soft-cap warns.
- [x] Discard clears proposal without mutating the note.
- [x] Replace never fires without review focus.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG **1.22.0** + version bump
- [x] Check off DESIDERATA
