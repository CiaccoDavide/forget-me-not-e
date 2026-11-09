# ADR-0002: Preview fence pipeline order

## Status

Accepted

## Context

Multiple fenced languages (`tmn-canvas`, `tmn-lock`, `tmn-query`, `tmn-card`, `tmn-script` / `tmn-three`) must coexist in one note without fighting a single regex.

## Decision

[MarkdownPreview](../../src/editor/MarkdownPreview.tsx) splits nested segments in this order:

1. **canvas** (`splitCanvasBlocks`)  
2. **lock** (`splitLockBlocks`)  
3. **query** (`splitQueryBlocks`)  
4. **card** (`splitCardBlocks`)  
5. **script** (`splitScriptBlocks`) → remaining markdown → `MarkdownChunk`

New fence kinds plug into this chain (usually after query / before script unless they need outer exclusivity like canvas).

`mermaid` fences are not part of this chain: they're rendered inside `MarkdownChunk` (`src/editor/mermaidRender.ts`).

## Consequences

- Export HTML may expand live fences (e.g. query → static list, card → Front/Back) before `markdownToHtml`.  
- Insert stubs live in NoteEditor Insert menu; not every fence needs an Insert entry (query historically did not).  
- Do not flatten all fences into one mega-regex without a strong reason.
