# Voice → structured

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Capture & daily rhythm  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Dictation yields actionable markdown, not only a paragraph blob.

## Surface

After Whisper insert / audio final transcript, optional Extract… → Needle-style local propose title/tags/@due/@event; user confirms.

## Non-goals

- Always-on post-process
- Cloud LLM
- Mutating transcript without confirm

## Reuse in codebase

- Needle confidence gate + confirm UI
- Whisper STT pipeline
- slash/format due helpers

## Plan

1. Define extract prompt + structured proposal schema (title, tags[], due[], event[], body).
2. UI entry points: Dictate toolbar “Extract…”, audio note “Extract…”.
3. Reuse Needle confirm list; Insert / Replace selection / Discard.
4. Respect STT + UI locale in prompt; fail soft if Assist/Needle runtime missing.

## Acceptance criteria

- [ ] Cancel leaves original transcript untouched.
- [ ] Works with STT language prefs.
- [ ] No network required.

## Test plan

- [ ] Manual: dictate paragraph with a date → Extract → confirm @due line.
- [ ] Manual: cancel path.

## Risks & open questions

- Model quality on tiny local LLMs — keep proposals editable before insert.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
