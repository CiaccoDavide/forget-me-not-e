# Map modes

**Status:** shipped (1.19.0)  
**Priority:** P2  
**Size:** S–M  
**Category:** Graph & navigation  
**Bundle:** Knowledge graph  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Insight graph usable on large vaults.

## Surface

Graph filter modes: All · Tag · Folder · Open tasks · Wiki-only; persist in app config.

## Non-goals

- 3D graph
- Server-side layout

## Reuse in codebase

- Insight SVG force graph
- tag chips
- tasks scan

## Plan

1. Add mode state + UI segmented control on Insight graph.
2. Filter nodes/edges before layout; wiki-only drops tag edges.
3. Persist last mode; empty state copy.

## Acceptance criteria

- [x] Filter updates without full thrash.
- [x] Empty state explains no edges.
- [x] Mode restored next session.

## Test plan

- [ ] Manual: tag filter; open-tasks filter on fixture vault.

## Risks & open questions

- Layout jump — freeze simulation seed or animate less.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
