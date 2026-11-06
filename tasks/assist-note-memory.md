# Note-scoped Assist memory

**Status:** shipped (1.23.0)  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Sticky facts Assist shouldn’t re-ask every time on this note.

## Surface

Sidecar `.forgetmenote/assist-memory/<hash>.md`; Assist rail editor; 4 KB cap; inject into system prompt; clear on trash.

## Non-goals

- Cloud memory sync
- Cross-note automatic memory
- Frontmatter `assistMemory` (deferred)

## Acceptance criteria

- [x] Never leaves device as AI cloud.
- [x] User-editable; cap enforced.
- [x] Deleting/trashing the note clears memory.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG **1.23.0** + version bump
- [x] Check off DESIDERATA
