# Offline second-brain recipes

**Status:** shipped (1.12.0)  
**Priority:** P1  
**Size:** S–M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

One-click workflows without retyping prompts.

## Surface

Shipped + user presets; store `.forgetmenote/assist-recipes.json`; export/import JSON.

## Non-goals

- Marketplace
- Cloud recipe sync

## Reuse in codebase

- Assist chat send
- Settings panels

## Plan

1. Schema: id, title, prompt, mode (selection | note).
2. Ship Weekly review, Meeting → actions, ELI5, Critique.
3. Settings CRUD + Assist menu; export/import.
4. Later: bind toolHints when Assist actions ship.

## Acceptance criteria

- [x] Fully offline.
- [x] JSON round-trip.
- [x] User recipes survive restart.

## Test plan

- [x] Manual: run Weekly review on note.
- [x] Import JSON.

## Risks & open questions

- Prompt length vs tiny models — keep defaults short.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
