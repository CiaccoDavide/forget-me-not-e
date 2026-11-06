# Widget / Lock Screen glance

**Status:** planned  
**Priority:** P4  
**Size:** L  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Today’s top items outside the main window.

## Surface

macOS WidgetKit first; local snapshot file (overdue + next 3); no network.

## Non-goals

- Android/iOS companion app
- Push from cloud

## Reuse in codebase

- tasks scan
- reminders agent patterns

## Plan

1. Define snapshot JSON schema written by app on refresh.
2. macOS widget extension reading snapshot (Tauri/Xcode integration research).
3. Fail soft if stale/missing.
4. Defer Win/Linux.

## Acceptance criteria

- [ ] Local only.
- [ ] Soft fail if app hasn’t run.
- [ ] Privacy copy in Settings.

## Test plan

- [ ] Manual: widget shows after app open.
- [ ] Delete snapshot → empty state.

## Risks & open questions

- Tauri+WidgetKit packaging complexity — spike before commit.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
