# Transclusion

**Status:** planned (implementation plan ready → **1.21.0**)  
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
- Preview post-HTML decorate pipeline — [`src/editor/MarkdownPreview.tsx`](../src/editor/MarkdownPreview.tsx)
- Bodies from SearchCorpus (`doc.lines`) — no per-keystroke vault re-read
- `buildStandaloneNoteHtml` — [`src/editor/exportNote.ts`](../src/editor/exportNote.ts)
- `parseFrontmatter` to strip YAML from embeds

## Plan

1. New `src/meta/transclusion.ts`: bang parse, heading slice, `decorateTransclusions`, `bodiesFromCorpus`.
2. Harden wiki decorate so `![[…]]` is not split into `!` + wiki span.
3. Wire preview (corpus) then HTML export (inline + caption).
4. i18n stubs for cycle/depth; CSS `.md-transclusion`.

## Acceptance criteria

- [ ] Source stays portable `![[…]]` text.
- [ ] Depth ≤3; cycles don’t loop.
- [ ] Export HTML inlines body with source caption.
- [ ] Missing target creates via existing confirm.

## Test plan

- [ ] Unit: heading slice + cycle/depth stubs.
- [ ] Manual: nested include depth 3; missing create; export.

## Risks

- Large includes — rely on corpus + depth cap; no lazy fetch in MVP.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG **1.21.0** + version bump
- [ ] Check off DESIDERATA + trim P2 in this README
