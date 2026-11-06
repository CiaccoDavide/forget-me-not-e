# Offline second-brain recipes

**Status:** planned  
**Priority:** P1  
**Size:** S–M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

One-click workflows without retyping prompts.

## Surface

Shipped + user presets; store app config or .forgetmenote/assist-recipes.json; export/import JSON.

## Non-goals

- Marketplace
- Cloud recipe sync

## Reuse in codebase

- Assist chat send
- Settings panels

## Plan

1. Schema: id, title, prompt, optional toolHints.
2. Ship Weekly review, Meeting → actions, ELI5, Critique.
3. Settings CRUD + Assist menu; export/import.
4. Later: bind toolHints when Assist actions ship.

## Acceptance criteria

- [ ] Fully offline.
- [ ] JSON round-trip.
- [ ] User recipes survive restart.

## Test plan

- [ ] Manual: run Weekly review on note.
- [ ] Import JSON.

## Risks & open questions

- Prompt length vs tiny models — keep defaults short.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
