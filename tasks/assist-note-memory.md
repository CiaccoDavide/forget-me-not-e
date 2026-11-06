# Note-scoped Assist memory

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Sticky facts Assist shouldn’t re-ask every time.

## Surface

Frontmatter assistMemory or .forgetmenote/assist-memory/<hash>.md; rail editor; size-capped injection.

## Non-goals

- Cloud memory sync
- Cross-note automatic memory

## Reuse in codebase

- Assist rail
- frontmatter parse
- gitignore meta patterns

## Plan

1. Choose storage (prefer sidecar under .forgetmenote for less YAML churn).
2. Rail UI read/write; inject into prompt with cap.
3. Clear on note delete; document privacy.

## Acceptance criteria

- [ ] Never leaves device as AI cloud.
- [ ] User-editable.
- [ ] Cap enforced.

## Test plan

- [ ] Manual: set memory → new chat sees it.
- [ ] Delete note clears sidecar.

## Risks & open questions

- Stale memory — show in UI always.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
