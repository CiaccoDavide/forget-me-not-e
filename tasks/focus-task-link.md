# Focus ↔ task

**Status:** shipped (1.17.0)  
**Priority:** P2  
**Size:** S–M  
**Category:** Tasks & calendar depth  
**Bundle:** Calendar depth  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Closing a Focus block can close the work item.

## Surface

On Focus complete for note-linked timer with lineIndex, offer Mark task done; prefs ask/always/never.

## Non-goals

- After-Quit agent mutating vault
- Auto-complete without pref

## Reuse in codebase

- FocusLaunch linkedNotePath
- toggle task helpers
- session log

## Plan

1. Plumb lineIndex through Focus launch from editor/checklist.
2. Complete dialog + pref in Settings → Focus.
3. Toggle - [x] via read/write note; optional session stub line.

## Acceptance criteria

- [x] Never auto without pref.
- [x] Agent reminder does not mutate vault.
- [x] Works in-session only for mutation.

## Test plan

- [ ] Manual: start focus on task line → complete → mark done.
- [ ] Pref never.

## Risks & open questions

- Stale lineIndex if note edited during focus — re-resolve by task text hash optional.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
