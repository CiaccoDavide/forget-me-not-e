# Diff-aware rewrite

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Grammar / summarize / rewrite never blind-Replace.

## Surface

Side-by-side or inline line diff of original vs proposal; Copy · Insert below · Replace · Discard; Replace disabled until user has focused/acknowledged the diff.

## Non-goals

- Word-level semantic merge AI
- Auto-apply from recipes

## Reuse in codebase

- Assist Summarize / Grammar / recipe apply → Copy / Insert / Replace chrome in Assist rail + NoteEditor
- Selection ranges already passed into Assist actions
- Recipes shipped (**1.12.0**) — same action buttons should share the gate
- Note history snapshots remain the undo backstop after Replace

## Plan

1. Pure line-diff helper (LCS or myers) original vs proposal; soft-cap with warning.
2. Diff panel in Assist rail (scrollable); keyboard focus = “reviewed”.
3. Gate Replace (and recipe Replace) on reviewed; Insert below / Copy always available.
4. Works for selection and whole-note paths.

## Acceptance criteria

- [ ] Selection and whole-note.
- [ ] Large diffs scroll; soft-cap warns.
- [ ] Discard clears proposal without mutating the note.
- [ ] Replace never fires without review focus.

## Test plan

- [ ] Manual: grammar on paragraph → diff → replace / discard.
- [ ] Manual: recipe “Critique” → Insert below without Replace.

## Depends / unlocks

- **Unlocks:** [Assist actions with confirm](./assist-actions-confirm.md) (trust pattern for mutations).

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
