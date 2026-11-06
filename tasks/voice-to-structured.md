# Voice → structured

**Status:** shipped (1.15.0)  
**Priority:** P2  
**Size:** M  
**Category:** Capture & daily rhythm  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Dictation yields actionable markdown, not only a paragraph blob.

## Surface

After Whisper insert / audio final transcript, optional Extract… → Assist JSON propose title/tags/@due/@event; user confirms.

## Non-goals

- Always-on post-process
- Cloud LLM
- Mutating transcript without confirm

## Reuse in codebase

- Assist `assistComplete` + confirm chrome
- Whisper STT pipeline
- `parseNaturalDate` / `@due` / `@event` helpers

## Plan

1. Define extract prompt + structured proposal schema (title, tags[], due[], event[], body).
2. UI entry points: Dictate strip “Extract…”, audio note with transcript.
3. Editable confirm: Insert / Replace / Discard.
4. Respect STT + UI locale in prompt; fail soft if Assist runtime missing.

## Acceptance criteria

- [x] Cancel leaves original transcript untouched.
- [x] Works with STT language prefs.
- [x] No network required.

## Test plan

- [x] Manual: dictate paragraph with a date → Extract → confirm @due line.
- [x] Manual: cancel path.

## Risks & open questions

- Model quality on tiny local LLMs — proposals editable before insert.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
