# Zen / typewriter

**Status:** shipped (1.14.0)  
**Priority:** P1  
**Size:** S  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Distraction-free writing.

## Surface

Hide sidebar/Ambient/secondary nav; center column; optional typewriter scroll; Esc exits.

## Non-goals

- Full screen exclusive app mode requirement

## Reuse in codebase

- Readable mode
- editor view modes
- shortcuts

## Plan

1. Zen layout CSS + Workspace chrome flags.
2. Typewriter scroll option via CM scrollIntoView.
3. Shortcut + Esc; disable or source-only split.

## Acceptance criteria

- [x] Dirty/save/Focus tray still work.
- [x] Split doesn’t break badly.
- [x] Esc restores.

## Test plan

- [x] Manual: zen write + save + exit.

## Risks & open questions

- Tray/focus visibility — keep minimal status.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
