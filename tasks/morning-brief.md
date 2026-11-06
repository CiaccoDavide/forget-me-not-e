# Morning brief

**Status:** shipped (1.8.0)  
**Priority:** P1  
**Size:** M  
**Category:** Capture & daily rhythm  
**Bundle:** Daily start  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Open the app and see what matters today without hunting Inbox / Calendar / Upcoming.

## Surface

Dedicated main-mode pane (or first-run-of-day modal) fed by the existing vault index — not a cloud digest.

## Non-goals

- LaunchAgent that auto-opens the brief
- Cloud digest / email morning mail
- Silent Assist writes into the vault

## Reuse in codebase

- vault index / tasks scan
- dailyNotePath helpers
- pinned notes in vault settings
- Assist rail Insert-only path
- quiet hours prefs

## Plan

1. Define BriefModel: overdue tasks, today’s events, pins, yesterday/today daily paths.
2. Add mainMode `brief` (or modal) + Workspace wiring; deep-link rows via existing openNote({ line }).
3. Pref: show-on-open / dismiss-for-today (app config date key).
4. Optional Assist “3 priorities”: prompt only → Insert markdown into today’s daily or clipboard.
5. Perf pass: build from in-memory index; no full vault re-read on open.

## Acceptance criteria

- [ ] Cold open with warm index shows brief in ≤1s on a mid-size vault.
- [ ] Every row opens the correct note/line.
- [ ] Works fully offline; Assist optional and never auto-writes.
- [ ] Dismiss-for-today sticks until local midnight.

## Test plan

- [ ] Unit: BriefModel from fixture tasks/events/pins.
- [ ] Manual: open vault → brief → click overdue → editor at checklist line.
- [ ] Manual: Assist suggest → Insert into daily; cancel leaves vault unchanged.

## Risks & open questions

- Competes with Upcoming strip — keep brief as summary, Upcoming as live sidebar.
- Assist latency — keep priorities behind a button.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
