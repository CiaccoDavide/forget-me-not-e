# Task plans — brainstorm backlog

Plans from `DESIDERATA.md` § Brainstorm — next product layers. Review priorities below, then pick a wave to implement.

## Priority legend

| Priority | Meaning |
| --- | --- |
| **P1** | Next wave — high user value, fits local-first core, unlocks habits or other tasks |
| **P2** | Soon — clear value; do after / alongside P1; moderate complexity |
| **P3** | Later — deeper product layers; often depends on P1–P2 or is a larger build |
| **P4** | Parked — platform / security / packaging-heavy; after signing & a deliberate risk pass |

**Sizing:** S ≤1 day · M few days · L multi-week / multi-surface.

---

## By category (with priority)

### 1. Capture & daily rhythm

Ritual: dump → file → see today.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Inbox note](./inbox-note.md) | M | Foundation for capture; Morning brief links here |
| **P1** | [Morning brief](./morning-brief.md) | M | Flagship daily surface; needs index (and benefits from Inbox) |
| **P2** | [Context capture](./context-capture.md) | S–M | Cheap win once Inbox/capture path is solid |
| **P2** | [Voice → structured](./voice-to-structured.md) | M | Nice after Needle/Assist polish; optional Extract |

### 2. Tasks & calendar depth

Time system beyond `@due` alone.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Waiting-for / deferred](./waiting-deferred.md) | M | Unblocks honest task parking; Inbox/Upcoming reuse |
| **P2** | [Project rollup](./project-rollup.md) | M | Pairs with Living queries; sidebar health |
| **P2** | [Focus ↔ task](./focus-task-link.md) | S–M | Small glue; after Focus launch carries line |
| **P3** | [Time blocking](./time-blocking.md) | M–L | Calendar DnD; ship day view before week |

### 3. Graph & navigation

Wiki depth without a second database.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Bidirectional create](./bidirectional-create.md) | S | Fast win; starts Knowledge graph |
| **P2** | [Breadcrumb + trail](./breadcrumb-trail.md) | S | Navigation UX; independent |
| **P2** | [Map modes](./map-modes.md) | S–M | Insight graph usability |
| **P2** | [Unlinked mentions](./unlinked-mentions.md) | M | Backlinks rail; after corpus comfort |
| **P3** | [Transclusion](./transclusion.md) | M | Listed under Rich content too; preview + export |

### 4. Rich content

Markdown that *does* something in preview.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Readable mode](./readable-mode.md) | S | Quick polish; composes with Zen |
| **P2** | [Transclusion](./transclusion.md) | M | `![[Note#Heading]]`; portable syntax |
| **P3** | [Embed live query blocks](./tmn-query.md) | L | Living dashboards; largest rich-content bet |
| **P3** | [Flashcards from notes](./flashcards-srs.md) | M–L | New product loop; fence-first MVP |

### 5. Assist & Needle

Safer on-device writing / action loop.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Offline second-brain recipes](./assist-recipes.md) | S–M | Immediate Assist value; no new mutation surface |
| **P2** | [Diff-aware rewrite](./diff-aware-rewrite.md) | M | Trust for Replace; do before gated writes |
| **P2** | [Note-scoped Assist memory](./assist-note-memory.md) | M | Sticky context; sidecar preferred |
| **P3** | [Assist actions with confirm](./assist-actions-confirm.md) | L | Needs recipes + diff trust; Needle-parity tools |

### 6. Vault ops & trust

Health, sync, hardening.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Vault doctor auto-fixes](./vault-doctor-fixes.md) | S–M | Extends shipped health check |
| **P3** | [Conflict timeline](./conflict-timeline.md) | L | Real sync painkiller; careful git UX |
| **P4** | [Encryption at rest](./encryption-at-rest.md) | L | Security review required |
| **P4** | [Plugin-lite hooks](./plugin-lite-hooks.md) | L | Declarative MVP only; exfil risk |

### 7. Platform feel

Chrome, desks, import, OS glance.

| Pri | Plan | Size | Notes |
| --- | --- | --- | --- |
| **P1** | [Zen / typewriter](./zen-typewriter.md) | S | Pairs with Readable; low risk |
| **P2** | [Space-switcher](./space-switcher.md) | M | Perspectives → “desks” |
| **P3** | [Import from Obsidian / Logseq](./import-obsidian-logseq.md) | M–L | Acquisition / migration |
| **P4** | [Widget / Lock Screen glance](./widget-glance.md) | L | macOS packaging spike first |

---

## Priority queues (flat)

### P1 — proposed next wave

| # | Plan | Category | Size |
| --- | ---: | --- | --- |
| 1 | [Inbox note](./inbox-note.md) | Capture | M |
| 2 | [Morning brief](./morning-brief.md) | Capture | M |
| 3 | [Waiting-for / deferred](./waiting-deferred.md) | Tasks | M |
| 4 | [Bidirectional create](./bidirectional-create.md) | Graph | S |
| 5 | [Readable mode](./readable-mode.md) | Rich | S |
| 6 | [Offline second-brain recipes](./assist-recipes.md) | Assist | S–M |
| 7 | [Vault doctor auto-fixes](./vault-doctor-fixes.md) | Vault ops | S–M |
| 8 | [Zen / typewriter](./zen-typewriter.md) | Platform | S |

**Suggested first epic after review:** **Daily start** = Inbox note → Morning brief (then Context capture as P2 add-on).

### P2 — soon

Context capture · Voice → structured · Project rollup · Focus ↔ task · Breadcrumb + trail · Map modes · Unlinked mentions · Transclusion · Diff-aware rewrite · Assist note memory · Space-switcher

### P3 — later

Time blocking · `tmn-query` · Flashcards · Assist actions with confirm · Conflict timeline · Import Obsidian/Logseq

### P4 — parked

Encryption at rest · Plugin-lite hooks · Widget glance  
*(plus DESIDERATA leftovers outside this folder: signing/notarization, non-git sync, offline sync queue, web clipper)*

---

## Dependency sketch

```text
Inbox note ──────────────► Morning brief
        └──── Context capture

Recipes ──► Diff-aware rewrite ──► Assist actions (confirm)
Waiting/defer ──► Project rollup
Bidirectional create ──► Unlinked mentions ──► Transclusion
Readable ◄──► Zen
Health check (shipped) ──► Vault doctor
Focus launch line ──► Focus ↔ task
@event + daily notes ──► Time blocking
Search query lang ──► tmn-query ◄── Project rollup (sibling)
```

---

## Full alphabetical index

| Plan | Pri | Size | Category | Bundle |
| --- | --- | --- | --- | --- |
| [Assist actions with confirm](./assist-actions-confirm.md) | P3 | L | Assist & Needle | Assist recipes |
| [Breadcrumb + trail](./breadcrumb-trail.md) | P2 | S | Graph & navigation | — |
| [Bidirectional create](./bidirectional-create.md) | P1 | S | Graph & navigation | Knowledge graph |
| [Conflict timeline](./conflict-timeline.md) | P3 | L | Vault ops & trust | — |
| [Context capture](./context-capture.md) | P2 | S–M | Capture & daily rhythm | Daily start |
| [Diff-aware rewrite](./diff-aware-rewrite.md) | P2 | M | Assist & Needle | Assist recipes |
| [Embed live query blocks](./tmn-query.md) | P3 | L | Rich content | Living queries |
| [Encryption at rest](./encryption-at-rest.md) | P4 | L | Vault ops & trust | — |
| [Flashcards from notes](./flashcards-srs.md) | P3 | M–L | Rich content | — |
| [Focus ↔ task](./focus-task-link.md) | P2 | S–M | Tasks & calendar depth | Calendar depth |
| [Import from Obsidian / Logseq](./import-obsidian-logseq.md) | P3 | M–L | Platform feel | — |
| [Inbox note](./inbox-note.md) | P1 | M | Capture & daily rhythm | Daily start |
| [Map modes](./map-modes.md) | P2 | S–M | Graph & navigation | Knowledge graph |
| [Morning brief](./morning-brief.md) | P1 | M | Capture & daily rhythm | Daily start |
| [Note-scoped Assist memory](./assist-note-memory.md) | P2 | M | Assist & Needle | Assist recipes |
| [Offline second-brain recipes](./assist-recipes.md) | P1 | S–M | Assist & Needle | Assist recipes |
| [Plugin-lite hooks](./plugin-lite-hooks.md) | P4 | L | Vault ops & trust | — |
| [Project rollup](./project-rollup.md) | P2 | M | Tasks & calendar depth | Living queries |
| [Readable mode](./readable-mode.md) | P1 | S | Rich content | — |
| [Space-switcher](./space-switcher.md) | P2 | M | Platform feel | — |
| [Time blocking](./time-blocking.md) | P3 | M–L | Tasks & calendar depth | Calendar depth |
| [Transclusion](./transclusion.md) | P2 | M | Rich content | Knowledge graph |
| [Unlinked mentions](./unlinked-mentions.md) | P2 | M | Graph & navigation | Knowledge graph |
| [Vault doctor auto-fixes](./vault-doctor-fixes.md) | P1 | S–M | Vault ops & trust | — |
| [Voice → structured](./voice-to-structured.md) | P2 | M | Capture & daily rhythm | — |
| [Waiting-for / deferred](./waiting-deferred.md) | P1 | M | Tasks & calendar depth | Calendar depth |
| [Widget / Lock Screen glance](./widget-glance.md) | P4 | L | Platform feel | — |
| [Zen / typewriter](./zen-typewriter.md) | P1 | S | Platform feel | — |

---

## How to review

1. Skim **P1 — proposed next wave** — promote, demote, or cut.
2. Call out any **P2** you want pulled into the first epic.
3. Confirm **P4** stays parked (or bump Widget/Import if migration matters now).
4. Say which wave to start (e.g. “Daily start” or “all P1 S-items first”).
