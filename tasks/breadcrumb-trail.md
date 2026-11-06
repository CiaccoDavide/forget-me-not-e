# Breadcrumb + trail

**Status:** shipped (1.18.0)  
**Priority:** P2  
**Size:** S  
**Category:** Graph & navigation  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Navigate history like a browser, not only wiki clicks.

## Surface

Recent note stack (~50); ⌘[/⌘] back/forward; folder crumb under title.

## Non-goals

- macOS swipe nav
- Cross-vault trail

## Reuse in codebase

- Workspace openNote
- shortcuts cheatsheet

## Plan

1. History stack + index in Workspace; push on openNote (dedupe sequential).
2. Bind Mod-[ / Mod-]; ignore when CodeMirror/search steals (document).
3. Crumb UI under editor title; click folder sets sidebar filter.

## Acceptance criteria

- [x] Trail survives view-mode switches.
- [x] Doesn’t fight CM undo.
- [x] Cap respected.

## Test plan

- [ ] Manual: A→B→C, back twice, forward once.

## Risks & open questions

- Shortcut conflicts — list in ShortcutsHelp.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
