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

macOS WidgetKit first (best-effort); data from a tiny local snapshot the app refreshes (overdue count + next 3 titles) — **no network**. Windows/Linux deferred or skip.

## Non-goals

- Android/iOS companion app
- Push from cloud
- Live vault FS access from the widget process

## Reuse in codebase

- Due-task scan + reminders agent patterns
- Tray overdue count already computed for tooltip
- Snapshot file under app support or vault meta (prefer app support for privacy)

## Plan

1. Define snapshot JSON schema; write on task poll / app active.
2. Spike Tauri + macOS widget extension packaging (blocker).
3. Widget reads snapshot; soft-empty if missing/stale.
4. Privacy copy in Settings; defer Win/Linux.

## Acceptance criteria

- [ ] Local only.
- [ ] Soft fail if app hasn’t run.
- [ ] Privacy = local only (documented).

## Test plan

- [ ] Manual: widget after app open; delete snapshot → empty state.

## Gate

- Packaging spike before any product commitment; after signing/notarization.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
