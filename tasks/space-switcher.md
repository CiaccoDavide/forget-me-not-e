# Space-switcher

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Perspectives feel like separate desks.

## Surface

Accent/icon/hotkey per Perspective; ⌘⌃1..9; header indicator; restore folders/filters/mode.

## Non-goals

- Cloud profiles
- OS virtual desktops

## Reuse in codebase

- Perspectives vault settings
- sidebar state

## Plan

1. Extend Perspective schema: color, icon, shortcut slot, mainMode.
2. Switcher UI + shortcuts.
3. Apply state on switch; persist.

## Acceptance criteria

- [ ] Vault JSON only.
- [ ] Switch restores expand/filters.
- [ ] Indicator visible.

## Test plan

- [ ] Manual: two spaces switch.

## Risks & open questions

- Shortcut collisions — Settings conflict UI.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
