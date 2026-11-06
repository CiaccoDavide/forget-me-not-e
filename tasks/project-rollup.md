# Project rollup

**Status:** shipped (1.16.0)  
**Priority:** P2  
**Size:** M  
**Category:** Tasks & calendar depth  
**Bundle:** Living queries  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

See project health without opening every note.

## Surface

Folder/tag rollup: open count, overdue, next due; click → scoped Inbox; tree badges.

## Non-goals

- Separate project DB
- Gantt

## Reuse in codebase

- tasks scan
- NoteTree virtualization
- TaskInbox filters

## Plan

1. Aggregate tasks by folder prefix and by tag.
2. Sidebar panel / popover on folder or tag chip.
3. Optional badge counts on folder rows (perf-safe).
4. Deep-link to Inbox with prefilled filter.

## Acceptance criteria

- [x] Updates after save.
- [x] Cheap enough for virtualized tree.
- [x] Scoped Inbox works.

## Test plan

- [x] Aggregation pure module (`src/tasks/rollup.ts`).
- [ ] Manual: folder with mixed dues.

## Risks & open questions

- Badge churn — debounce from index refresh.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
