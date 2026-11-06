# Task plans — brainstorm backlog

Plans from `DESIDERATA.md` § Brainstorm. **Product P2 is clear** (Space-switcher **1.24.0**). This file is the living queue for what remains (P3+ and platform leftovers).

**Sizing:** S ≤1 day · M few days · L multi-week / multi-surface.

| Priority | Meaning |
| --- | --- |
| **P2** | Next product wave — clear value, fits local-first core |
| **P3** | Later — larger surface or depends on P2 trust/UX |
| **P4** | Parked — security / packaging / OS extensions after a deliberate pass |

Also outside this folder (see DESIDERATA top sections): **code signing / notarization**, non-git sync, offline sync queue, web clipper.

---

## Pending queues

### P2 — next product wave

*(empty — last item was Space-switcher 1.24.0)*

### P3 — later

| Plan | Size | Notes |
| --- | ---: | --- |
| [OpenDyslexic preview font](./open-dyslexic-preview.md) | S | Settings preview font; local OFL face |
| [Time blocking](./time-blocking.md) | M–L | Calendar day/week DnD → `@event`; ship day before week |
| [Task board](./task-board.md) | L | Local Trello-like board ↔ notes/tasks/calendar; remotes later |
| [Embed live query blocks](./tmn-query.md) | L | Living queries epic (rollup already shipped) |
| [Assist actions with confirm](./assist-actions-confirm.md) | L | After diff trust; Needle-parity tools + confirm |
| [Conflict timeline](./conflict-timeline.md) | L | File-level Ours/Theirs after GitHub rebase fail |
| [Import from Obsidian / Logseq](./import-obsidian-logseq.md) | M–L | Acquisition wizard; non-destructive copy |
| [Flashcards from notes](./flashcards-srs.md) | M–L | Optional product loop; fence-first MVP |

### P4 — parked

| Plan | Size | Gate |
| --- | ---: | --- |
| [Encryption at rest](./encryption-at-rest.md) | L | Threat model + security review |
| [Plugin-lite hooks](./plugin-lite-hooks.md) | L | Declarative rules only until sandbox story is solid |
| [Widget / Lock Screen glance](./widget-glance.md) | L | macOS WidgetKit packaging spike |

---

## Dependency sketch (remaining)

```text
Knowledge graph (done through Transclusion 1.21)

Recipes + Diff-aware + Memory (done) ──► Assist actions (confirm)

Perspectives + Space-switcher (done 1.24)

Project rollup (done) ──► tmn-query
@event + daily notes (done) ──► Time blocking
Tasks + calendar (done) ──► Task board ──► (later) read-only Trello/Jira
Gentler conflict UX (done) ──► Conflict timeline
```

---

## Suggested bundles (remaining)

| Bundle | Items | Status |
| --- | --- | --- |
| Knowledge graph | — | Complete (Transclusion 1.21) |
| Assist recipes | Assist actions with confirm | Recipes + Diff-aware + Memory shipped |
| Living queries | `tmn-query` | Rollup shipped |
| Calendar depth | Time blocking | Waiting/Focus↔task shipped |
| Boards | Task board | — |
| Desks | — | Complete (Space-switcher 1.24) |

---

## Shipped archive (brainstorm)

| Plan | Version | Bundle |
| --- | --- | --- |
| [Readable mode](./readable-mode.md) | 1.11.0 | — |
| [Offline second-brain recipes](./assist-recipes.md) | 1.12.0 | Assist recipes |
| [Vault doctor auto-fixes](./vault-doctor-fixes.md) | 1.13.0 | — |
| [Zen / typewriter](./zen-typewriter.md) | 1.14.0 | — |
| [Voice → structured](./voice-to-structured.md) | 1.15.0 | — |
| [Project rollup](./project-rollup.md) | 1.16.0 | Living queries |
| [Focus ↔ task](./focus-task-link.md) | 1.17.0 | Calendar depth |
| [Breadcrumb + trail](./breadcrumb-trail.md) | 1.18.0 | — |
| [Map modes](./map-modes.md) | 1.19.0 | Knowledge graph |
| [Unlinked mentions](./unlinked-mentions.md) | 1.20.0 | Knowledge graph |
| [Transclusion](./transclusion.md) | 1.21.0 | Knowledge graph |
| [Diff-aware rewrite](./diff-aware-rewrite.md) | 1.22.0 | Assist recipes |
| [Note-scoped Assist memory](./assist-note-memory.md) | 1.23.0 | Assist recipes |
| [Space-switcher](./space-switcher.md) | 1.24.0 | Desks |
| [Inbox note](./inbox-note.md) | 1.8.0 | Daily start |
| [Morning brief](./morning-brief.md) | 1.8.0 | Daily start |
| [Context capture](./context-capture.md) | 1.8.0 | Daily start |
| [Waiting-for / deferred](./waiting-deferred.md) | 1.9.0 | Calendar depth |
| [Bidirectional create](./bidirectional-create.md) | 1.10.0 | Knowledge graph |

---

## Full alphabetical index

| Plan | Status | Pri | Size |
| --- | --- | --- | ---: |
| [Assist actions with confirm](./assist-actions-confirm.md) | planned | P3 | L |
| [Breadcrumb + trail](./breadcrumb-trail.md) | shipped 1.18 | — | S |
| [Bidirectional create](./bidirectional-create.md) | shipped 1.10 | — | S |
| [Conflict timeline](./conflict-timeline.md) | planned | P3 | L |
| [Context capture](./context-capture.md) | shipped 1.8 | — | S–M |
| [Diff-aware rewrite](./diff-aware-rewrite.md) | shipped 1.22 | — | M |
| [Embed live query blocks](./tmn-query.md) | planned | P3 | L |
| [Encryption at rest](./encryption-at-rest.md) | planned | P4 | L |
| [Flashcards from notes](./flashcards-srs.md) | planned | P3 | M–L |
| [Focus ↔ task](./focus-task-link.md) | shipped 1.17 | — | S–M |
| [Import from Obsidian / Logseq](./import-obsidian-logseq.md) | planned | P3 | M–L |
| [Inbox note](./inbox-note.md) | shipped 1.8 | — | M |
| [Map modes](./map-modes.md) | shipped 1.19 | — | S–M |
| [Morning brief](./morning-brief.md) | shipped 1.8 | — | M |
| [Note-scoped Assist memory](./assist-note-memory.md) | shipped 1.23 | — | M |
| [Offline second-brain recipes](./assist-recipes.md) | shipped 1.12 | — | S–M |
| [OpenDyslexic preview font](./open-dyslexic-preview.md) | planned | P3 | S |
| [Plugin-lite hooks](./plugin-lite-hooks.md) | planned | P4 | L |
| [Project rollup](./project-rollup.md) | shipped 1.16 | — | M |
| [Readable mode](./readable-mode.md) | shipped 1.11 | — | S |
| [Space-switcher](./space-switcher.md) | shipped 1.24 | — | M |
| [Task board](./task-board.md) | planned | P3 | L |
| [Time blocking](./time-blocking.md) | planned | P3 | M–L |
| [Transclusion](./transclusion.md) | shipped 1.21 | — | M |
| [Unlinked mentions](./unlinked-mentions.md) | shipped 1.20 | — | M |
| [Vault doctor auto-fixes](./vault-doctor-fixes.md) | shipped 1.13 | — | S–M |
| [Voice → structured](./voice-to-structured.md) | shipped 1.15 | — | M |
| [Waiting-for / deferred](./waiting-deferred.md) | shipped 1.9 | — | M |
| [Widget / Lock Screen glance](./widget-glance.md) | planned | P4 | L |
| [Zen / typewriter](./zen-typewriter.md) | shipped 1.14 | — | S |
