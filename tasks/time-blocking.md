# Time blocking

**Status:** shipped 1.26.0  
**Priority:** —  
**Size:** M–L  
**Category:** Tasks & calendar depth  
**Bundle:** Calendar depth  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Plan the day by dragging time, not typing `@event` by hand.

## Surface

Calendar **day** view first: drag empty slot → create `@event(YYYY-MM-DD HH:MM-HH:MM Title)` on that day’s daily note; resize/move updates marker; 15m snap. Week view second.

## Non-goals

- Cloud calendar sync / SaaS conflict API
- Hard conflict resolution (visual overlap only)

## Reuse in codebase

- `@event` parser + calendar month/week/day — [`src/events/`](../src/events/), [`src/calendar/`](../src/calendar/)
- Daily note open-or-create helpers
- Needle already creates/edits calendar events — share write path

## Plan

1. Day-grid pointer drag → draft range + title prompt.
2. Write/update `@event` on daily note; open-or-create daily.
3. Move/resize existing event blocks; snap 15m.
4. Week view: same gestures once day is solid.

## Acceptance criteria

- [x] Valid markers; daily note open-or-create.
- [x] No SaaS dependency.
- [x] Day ships before week.

## Test plan

- [x] Manual: drag 10:00–11:00 → event on Daily.
- [x] Resize/move persists after reload.

## Depends / unlocks

- Waiting/defer + Focus↔task already shipped; this is the remaining Calendar-depth item.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
