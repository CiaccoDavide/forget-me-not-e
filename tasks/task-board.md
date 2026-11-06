# Task board

**Status:** shipped 1.27.0  
**Priority:** P3  
**Size:** L  
**Category:** Tasks & calendar depth  
**Bundle:** Boards  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

See and move work on a local Trello-like board that stays tied to vault notes, checklist tasks, and the calendar — without requiring a SaaS board as system of record.

## Surface

More menu **Task board** (`mainMode: board`): columns + cards; drag card between columns; card opens / links a note and/or an open checklist task (`- [ ]` + `@due`). Cards with due dates appear on Calendar. Board layout stored in `.forgetmenote/boards/default.json`.

## Non-goals (MVP)

- Real-time multiplayer / CRDT boards
- Full Jira workflow engines (sprints, story points, custom fields)
- Replacing Task Inbox or `@due` as the source of checklist truth

## Later (explicit follow-on)

- **Read-only remote boards** — link existing Trello / Jira boards; show cards non-editable with deep links out to the real item; no write-back. Separate plan once local board + OAuth/token story exists.

## Acceptance criteria

- [x] Local board CRUD; layout survives reload / sync (vault file).
- [x] Card ↔ note and/or checklist task round-trip.
- [x] Due-aware cards visible in Calendar without SaaS.
- [x] No remote board dependency for MVP.

## Depends / unlocks

- Builds on tasks + calendar already shipped; complements Time blocking (schedule) vs Board (status columns).
- Unlocks later read-only Trello/Jira mirrors.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (12 locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
