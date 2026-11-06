# Task plans — brainstorm backlog

Generated from `DESIDERATA.md` § Brainstorm — next product layers. Each file is an implementation plan ready to promote into an epic.

## Index

| Plan | Size | Category | Bundle |
| --- | --- | --- | --- |
| [Morning brief](./morning-brief.md) | M | Capture & daily rhythm | Daily start |
| [Inbox note](./inbox-note.md) | M | Capture & daily rhythm | Daily start |
| [Context capture](./context-capture.md) | S–M | Capture & daily rhythm | Daily start |
| [Voice → structured](./voice-to-structured.md) | M | Capture & daily rhythm | — |
| [Bidirectional create](./bidirectional-create.md) | S | Graph & navigation | Knowledge graph |
| [Unlinked mentions](./unlinked-mentions.md) | M | Graph & navigation | Knowledge graph |
| [Map modes](./map-modes.md) | S–M | Graph & navigation | Knowledge graph |
| [Breadcrumb + trail](./breadcrumb-trail.md) | S | Graph & navigation | — |
| [Waiting-for / deferred](./waiting-deferred.md) | M | Tasks & calendar depth | Calendar depth |
| [Project rollup](./project-rollup.md) | M | Tasks & calendar depth | Living queries |
| [Focus ↔ task](./focus-task-link.md) | S–M | Tasks & calendar depth | Calendar depth |
| [Time blocking](./time-blocking.md) | M–L | Tasks & calendar depth | Calendar depth |
| [Assist actions with confirm](./assist-actions-confirm.md) | L | Assist & Needle | Assist recipes |
| [Note-scoped Assist memory](./assist-note-memory.md) | M | Assist & Needle | Assist recipes |
| [Diff-aware rewrite](./diff-aware-rewrite.md) | M | Assist & Needle | Assist recipes |
| [Offline second-brain recipes](./assist-recipes.md) | S–M | Assist & Needle | Assist recipes |
| [Embed live query blocks (tmn-query)](./tmn-query.md) | L | Rich content | Living queries |
| [Flashcards from notes](./flashcards-srs.md) | M–L | Rich content | — |
| [Readable mode](./readable-mode.md) | S | Rich content | — |
| [Transclusion](./transclusion.md) | M | Rich content | Knowledge graph |
| [Conflict timeline](./conflict-timeline.md) | L | Vault ops & trust | — |
| [Vault doctor auto-fixes](./vault-doctor-fixes.md) | S–M | Vault ops & trust | — |
| [Encryption at rest](./encryption-at-rest.md) | L | Vault ops & trust | — |
| [Plugin-lite hooks](./plugin-lite-hooks.md) | L | Vault ops & trust | — |
| [Space-switcher](./space-switcher.md) | M | Platform feel | — |
| [Zen / typewriter](./zen-typewriter.md) | S | Platform feel | — |
| [Widget / Lock Screen glance](./widget-glance.md) | L | Platform feel | — |
| [Import from Obsidian / Logseq](./import-obsidian-logseq.md) | M–L | Platform feel | — |

## Suggested ship order (bundles first)

1. Daily start → `morning-brief`, `inbox-note` (+ optional `context-capture`)
2. Living queries → `tmn-query`, `project-rollup`
3. Knowledge graph → `transclusion`, `unlinked-mentions`, `bidirectional-create`
4. Assist recipes → `assist-recipes`, `diff-aware-rewrite`, then `assist-actions-confirm`
5. Calendar depth → `waiting-deferred`, `time-blocking`, `focus-task-link`

Platform L-items (`encryption-at-rest`, `plugin-lite-hooks`, `widget-glance`) after a security/distribution pass.

