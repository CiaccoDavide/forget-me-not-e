# Task board

**Status:** planned  
**Priority:** P3  
**Size:** L  
**Category:** Tasks & calendar depth  
**Bundle:** Boards  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

See and move work on a local Trello-like board that stays tied to vault notes, checklist tasks, and the calendar — without requiring a SaaS board as system of record.

## Surface

New main-mode (or More-menu) **Board** view: columns + cards; drag card between columns; card opens / links a note and/or an open checklist task (`- [ ]` + `@due`). Optional calendar connection: cards with due dates appear on Calendar / feed from `@due` on linked notes. Board layout stored in vault (JSON fence or `.forgetmenote/boards/…`).

## Non-goals (MVP)

- Real-time multiplayer / CRDT boards
- Full Jira workflow engines (sprints, story points, custom fields)
- Replacing Task Inbox or `@due` as the source of checklist truth

## Later (explicit follow-on)

- **Read-only remote boards** — link existing Trello / Jira boards; show cards non-editable with deep links out to the real item; no write-back. Separate plan once local board + OAuth/token story exists.

## Reuse in codebase

- Task scan / inbox / `@due` — [`src/tasks/`](../src/tasks/)
- Calendar + events — [`src/calendar/`](../src/calendar/), [`src/events/`](../src/events/)
- Canvas board patterns (pane chrome, DnD feel) — [`src/canvas/`](../src/canvas/) as UX reference only; board data model is separate
- Wiki / note open paths in Workspace

## Plan

1. **Data model** — board → columns → cards; card fields: title, notePath?, taskLineRef?, dueIso?, columnId; vault-local persist.
2. **Board UI** — column list, drag-and-drop between columns, add/rename/archive column; card click → open note / focus task line.
3. **Task link** — create card from open task or attach existing checklist line; completing the checklist can optionally archive/move card (settings).
4. **Calendar link** — cards with `dueIso` surface on Calendar day/week; creating/editing due updates the linked note marker when present.
5. **Entry points** — More menu + optional sidebar; empty state “New board”.
6. **Defer** remote Trello/Jira mirror to a follow-on task.

## Acceptance criteria

- [ ] Local board CRUD; layout survives reload / sync (vault file).
- [ ] Card ↔ note and/or checklist task round-trip.
- [ ] Due-aware cards visible in Calendar without SaaS.
- [ ] No remote board dependency for MVP.

## Test plan

- [ ] Manual: three columns; drag card; open linked note; set `@due`; see on Calendar.
- [ ] Sync: board file present in vault; second device sees columns after pull.

## Depends / unlocks

- Builds on tasks + calendar already shipped; complements Time blocking (schedule) vs Board (status columns).
- Unlocks later read-only Trello/Jira mirrors.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
