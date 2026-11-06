# Flashcards from notes

**Status:** planned  
**Priority:** P3  
**Size:** M–L  
**Category:** Rich content  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Light spaced repetition without Anki lock-in.

## Surface

tmn-card fence or Q::/A:: lines; .forgetmenote/srs.json SM-2-ish; Review UI.

## Non-goals

- Shared decks
- OCR
- Anki sync

## Reuse in codebase

- preview fences
- gitignore meta
- command palette

## Plan

1. Card extraction from notes.
2. SRS state file + algorithm MVP.
3. Review mode UI + palette command.
4. Ensure srs.json gitignored by default.

## Acceptance criteria

- [ ] Cards plain text in notes.
- [ ] Progress optional/gitignorable.
- [ ] Offline review.

## Test plan

- [ ] Unit: SM-2 scheduling.
- [ ] Manual: review queue.

## Risks & open questions

- Q:: false positives — prefer fenced cards for MVP.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
