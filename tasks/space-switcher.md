# Space-switcher

**Status:** shipped 1.24.0  
**Priority:** —  
**Size:** M  
**Category:** Platform feel  
**Bundle:** Desks  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Perspectives feel like separate desks, not just saved filter sets.

## Surface

Per Perspective: accent color, icon, optional ⌘⌃1..9 slot; header/sidebar indicator; switch restores folder expand + filters + `mainMode` if stored.

## Non-goals

- Cloud profiles
- OS virtual desktops
- Per-space vault roots (still one vault)

## Reuse in codebase

- `Perspective` + `persistPerspectives` / `applyPerspective` — [`src/app/Workspace.tsx`](../src/app/Workspace.tsx)
- Vault settings JSON (`perspectives`, `activePerspectiveId`)
- Sidebar perspectives list UI already exists — extend schema + chrome

## Plan

1. Extend Perspective schema: `accent`, `icon`, `shortcutSlot` (1–9), optional `mainMode`.
2. Settings or inline edit for accent/icon/slot; conflict UI if slot reused.
3. Global shortcuts ⌘⌃1..9; header chip shows active space.
4. On switch: existing apply + mainMode restore.

## Acceptance criteria

- [x] Vault JSON only (no cloud).
- [x] Switch restores expand/filters/(mode).
- [x] Indicator always visible when ≥1 perspective exists.

## Test plan

- [x] Manual: two spaces with different tags/folders; hotkey switch.
- [x] Slot collision → clear warning.

## Depends / unlocks

- Independent of Assist/graph work; good polish epic anytime.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
