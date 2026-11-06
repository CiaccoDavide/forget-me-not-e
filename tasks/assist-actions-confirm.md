# Assist actions with confirm

**Status:** shipped 1.28.0  
**Priority:** P3  
**Size:** L  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Assist can *propose* vault mutations like Needle, not only chat text.

## Surface

Allowlisted tools (`create_note`, `open_daily`, `append_to_note`, `add_checklist_item`) via an `assist-actions` fence after the reply; each batch needs explicit confirm; Settings kill switch (default off); optional action log under `.forgetmenote/assist/actions.jsonl`.

## Non-goals

- Silent multi-file writes
- Cloud tools
- Full Needle parity / Assist CLI native function-calling
- Auto-allow (always confirm in this ship)

## Acceptance criteria

- [x] “Weekly review” creates a note only after confirm.
- [x] Refuse path clear; toggle disables tools entirely.
- [x] No silent multi-file writes.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (12 locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
