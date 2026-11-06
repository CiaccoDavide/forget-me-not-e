# Readable mode

**Status:** shipped (1.11.0)  
**Priority:** P1  
**Size:** S  
**Category:** Rich content  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Long-form reading without chrome noise.

## Surface

Preview-only Readable toggle: measure clamp, type scale, hide chrome; print CSS aligned.

## Non-goals

- Full ebook reader
- Pagination engine

## Reuse in codebase

- view modes
- density tokens
- Zen (compose later)

## Plan

1. CSS data-readable + hide chrome classes.
2. Toggle in preview toolbar + shortcut.
3. Align print stylesheet.

## Acceptance criteria

- [x] One key exit.
- [x] Respects reduced-motion/density.
- [x] Doesn’t break edit mode.

## Test plan

- [x] Manual: long note readable + print preview.

## Risks & open questions

- Split view — force preview-only when Readable on.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
