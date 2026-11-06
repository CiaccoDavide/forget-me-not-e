# Import from Obsidian / Logseq

**Status:** planned  
**Priority:** P3  
**Size:** M–L  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Bring an existing plain-markdown vault into Forget me not(e) conventions.

## Surface

Wizard: dry-run map dailies/weeklies; report unknowns; non-destructive copy to new folder.

## Non-goals

- Full Dataview execution
- In-place mutate by default

## Reuse in codebase

- VaultGate open
- daily/weekly path helpers
- wiki compatibility

## Plan

1. Scan source tree; detect daily patterns.
2. Dry-run report UI (moves, unknowns).
3. Copy transform into destination vault.
4. Link README/DESIDERATA from wizard.

## Acceptance criteria

- [ ] Dry-run before write.
- [ ] User confirms.
- [ ] Wikilinks preserved when compatible.

## Test plan

- [ ] Fixture mini Obsidian vault import.
- [ ] Manual Logseq journal path.

## Risks & open questions

- Embed/asset paths — copy media/ best-effort.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
