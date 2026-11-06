# Inbox note

**Status:** shipped (1.8.0)  
**Priority:** P1  
**Size:** M  
**Category:** Capture & daily rhythm  
**Bundle:** Daily start  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Frictionless dump target; filing is a separate deliberate step.

## Surface

Default `Inbox.md` at vault root (path override in vault settings). Capture routes append here when enabled.

## Non-goals

- Gmail-style labels
- Multiple inboxes
- Automatic filing AI

## Reuse in codebase

- Quick Capture / tray / ⌘⇧N
- vault note template
- daily note open-or-create
- soft delete / trash

## Plan

1. Vault setting `inboxPath` (default Inbox.md); ensure file on first capture.
2. Route tray/global/⌘⇧N append vs dated Capture/… behind toggle “Capture to Inbox”.
3. Inbox toolbar: File to… (folder | Daily/today | pick note) for selection or heading block.
4. Filing: append body + optional [[Inbox]] backlink; remove from Inbox or leave stub.
5. i18n + DESIDERATA checkoff when shipped.

## Acceptance criteria

- [ ] Capture never asks for a title when Inbox mode is on.
- [ ] Filing never loses body text; Inbox remains plain markdown.
- [ ] Override path works; missing Inbox is created with vault template.

## Test plan

- [ ] Unit: append + file-to daily preserves markers.
- [ ] Manual: tray capture → Inbox; File to folder; backlink present.

## Risks & open questions

- Conflict with Capture/ dated workflow — keep toggle clear.
- Large Inbox performance — virtualize later if needed.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
