# Transclusion

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Rich content  
**Bundle:** Knowledge graph  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Compose notes by reference.

## Surface

![[Note]] / ![[Note#Heading]] in preview + HTML export; depth ≤3; missing → create affordance.

## Non-goals

- Editable nested WYSIWYG
- Binary embeds

## Reuse in codebase

- wiki resolve
- markdown preview
- HTML export

## Plan

1. Parse bang-wiki; resolve path + optional heading slice.
2. Preview render with depth guard + cycle detect.
3. Missing create affordance parity with wiki.
4. HTML export inline or clearly linked.

## Acceptance criteria

- [ ] Source stays portable wiki text.
- [ ] Depth ≤3.
- [ ] Cycles don’t infinite loop.

## Test plan

- [ ] Unit: heading slice.
- [ ] Manual: nested include depth 3.
- [ ] Export.

## Risks & open questions

- Large includes cost — lazy render.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
