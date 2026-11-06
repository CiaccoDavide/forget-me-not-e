# Bidirectional create

**Status:** shipped (1.10.0)  
**Priority:** P1  
**Size:** S  
**Category:** Graph & navigation  
**Bundle:** Knowledge graph  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

New [[X]] can become a real two-way link without opening X.

## Surface

Create & open / create stub checkbox: also add [[ThisNote]] to X.

## Non-goals

- Automatic backlink on every wiki click
- Graph DB

## Reuse in codebase

- wikiTargetToPath
- create wiki flow
- backlinks index

## Plan

1. Extend create-wiki confirm dialog with “Also link back” default on.
2. Append `[[Source]]` under ## Links or end of file; skip if already present (case-fold).
3. Refresh index/backlinks after write.

## Acceptance criteria

- [ ] No duplicate backlinks.
- [ ] Works for missing→create and existing targets.
- [ ] Source note unchanged except its new [[X]].

## Test plan

- [ ] Unit: already-linked skip.
- [ ] Manual: create missing wiki with backlink.

## Risks & open questions

- Concurrent edit of target — use normal disk-conflict path.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
