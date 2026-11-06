# Transclusion

**Status:** shipped (1.21.0)  
**Priority:** P2  
**Size:** M  
**Category:** Rich content  
**Bundle:** Knowledge graph  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Compose notes by reference without leaving markdown.

## Surface

`![[Note]]` / `![[Note#Heading]]` in preview + HTML export; depth ≤3; cycle stub; missing → same create affordance as wiki.

## Non-goals

- Editable nested WYSIWYG
- Binary / image bang-embeds (`![[photo.png]]`)

## Reuse in codebase

- `resolveWikiTarget` / `decorateWikiLinks` — [`src/meta/wiki.ts`](../src/meta/wiki.ts)
- `parseHeadings` for `#Heading` slice — [`src/editor/parseHeadings.ts`](../src/editor/parseHeadings.ts)
- Preview post-HTML decorate — [`src/meta/transclusion.ts`](../src/meta/transclusion.ts), [`src/editor/MarkdownPreview.tsx`](../src/editor/MarkdownPreview.tsx)
- Bodies from SearchCorpus (`doc.lines`)
- `buildStandaloneNoteHtml` — [`src/editor/exportNote.ts`](../src/editor/exportNote.ts)

## Acceptance criteria

- [x] Source stays portable `![[…]]` text.
- [x] Depth ≤3; cycles don’t loop.
- [x] Export HTML inlines body with source caption.
- [x] Missing target creates via existing confirm.

## Test plan

- [x] Heading slice + cycle/depth in `transclusion.ts`.
- [ ] Manual: nested include depth 3; missing create; export.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG **1.21.0** + version bump
- [x] Check off DESIDERATA + trim P2 in tasks README
