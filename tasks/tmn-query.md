# Embed live query blocks (tmn-query)

**Status:** planned  
**Priority:** P3  
**Size:** L  
**Category:** Rich content  
**Bundle:** Living queries  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Dashboards that stay markdown.

## Surface

```tmn-query fence with Search query language; live list in preview; click → note/line.

## Non-goals

- Network in fence
- Dataview compatibility guarantee

## Reuse in codebase

- Search query parser
- markdown preview fences (tmn-script pattern)
- vault index

## Plan

1. Register fence renderer in preview pipeline.
2. Execute query against corpus/tasks; cap results; error UI.
3. Click handlers → onOpenNote.
4. Refresh on index update; edit mode shows source.
5. Optional later: checkbox persist (explicit follow-up).

## Acceptance criteria

- [ ] Updates when index refreshes.
- [ ] Invalid query in-place error.
- [ ] No network.
- [ ] HTML export: static snapshot or link list.

## Test plan

- [ ] Unit: query fixtures.
- [ ] Manual: overdue query in note.
- [ ] Export HTML.

## Risks & open questions

- Heavy queries — hard cap + debounce.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
