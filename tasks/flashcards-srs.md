# Flashcards from notes

**Status:** shipped **1.31.0**  
**Priority:** P3  
**Size:** M–L  
**Category:** Rich content  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Light spaced repetition without Anki lock-in — cards live in notes.

## Surface

MVP: `tmn-card` fence (simple front/`---`/back) preferred over `Q::`/`A::` (false positives). Queue state in `.forgetmenote/srs.json` (SM-2-ish). Review UI from More menu / Needle `open_review`.

## Non-goals

- Shared decks / Anki sync
- OCR / image cards
- Cloud SRS

## Reuse in codebase

- Preview fence splitters (`tmn-script` pattern)
- `.forgetmenote/` gitignore meta patterns
- Command palette / Library chrome
- Optional Assist recipe later: “Make cards from selection” (after Assist actions)

## Plan

1. Extract cards from `tmn-card` fences only (MVP).
2. SRS state file + SM-2-ish schedule; gitignore by default.
3. Review mode UI + palette command.
4. Document that progress is optional/local.

## Acceptance criteria

- [x] Cards are plain text in notes.
- [x] Progress file optional/gitignorable.
- [x] Fully offline review.

## Test plan

- [x] Unit: scheduling (`src/cards/cards.selftest.ts`).
- [ ] Manual: review queue across two notes.

## Depends / unlocks

- Optional product loop; do not block Knowledge graph / Assist trust work.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
