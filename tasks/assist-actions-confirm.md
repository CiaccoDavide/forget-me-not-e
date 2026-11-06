# Assist actions with confirm

**Status:** planned  
**Priority:** P3  
**Size:** L  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Assist can propose vault mutations like Needle, not only chat text.

## Surface

Tool schemas subset with explicit confirm + confidence; Settings kill switch.

## Non-goals

- Silent multi-file writes
- Cloud tools

## Reuse in codebase

- Needle tool-calling + confidence gate
- Assist chat backend
- assist thread persistence

## Plan

1. Allowlist tools: create/append note, add checklist/@due, open daily.
2. Shared confirm UI with Needle; Assist Settings toggle default off.
3. Wire recipes that request tools through same gate.
4. Optional action log under .forgetmenote/assist/.

## Acceptance criteria

- [ ] Weekly review creates note only after confirm.
- [ ] Refuse path clear.
- [ ] Toggle disables tools entirely.

## Test plan

- [ ] Manual: tool propose → refuse.
- [ ] Manual: confirm create note.

## Risks & open questions

- Prompt injection — strict allowlist + confirm forever.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
