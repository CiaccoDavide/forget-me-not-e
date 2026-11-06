# Project rollup

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Tasks & calendar depth  
**Bundle:** Living queries  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

See project health without opening every note.

## Surface

Folder/tag rollup: open count, overdue, next due; click → scoped Inbox; optional tree badges.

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

- [ ] Updates after save.
- [ ] Cheap enough for virtualized tree.
- [ ] Scoped Inbox works.

## Test plan

- [ ] Unit: aggregation fixture.
- [ ] Manual: folder with mixed dues.

## Risks & open questions

- Badge churn — debounce from index refresh.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
