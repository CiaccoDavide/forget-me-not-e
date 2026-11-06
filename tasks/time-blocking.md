# Time blocking

**Status:** planned  
**Priority:** P3  
**Size:** M–L  
**Category:** Tasks & calendar depth  
**Bundle:** Calendar depth  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Plan the day by dragging time, not typing @event by hand.

## Surface

Calendar day/week drag empty slot → @event on that day’s daily note; resize/move; 15m snap.

## Non-goals

- Cloud calendar sync
- Hard conflict resolution

## Reuse in codebase

- @event parser
- dailyNotePath
- Calendar week/day views

## Plan

1. Pointer drag gesture on day/week grid → draft range.
2. Create/update @event marker in daily note; title prompt.
3. Move/resize updates marker; snap 15m.
4. Visual overlap only with tasks.

## Acceptance criteria

- [ ] Valid markers created.
- [ ] Daily note open-or-create.
- [ ] No SaaS dependency.

## Test plan

- [ ] Manual: drag 10:00–11:00 → event on Daily.
- [ ] Resize persists.

## Risks & open questions

- Complex week DnD — ship day view first.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
