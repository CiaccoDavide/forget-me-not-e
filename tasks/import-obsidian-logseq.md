# Import from Obsidian / Logseq

**Status:** shipped **1.30.0**  
**Priority:** P3  
**Size:** M–L  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Bring an existing plain-markdown vault into Forget me not(e) conventions without destroying the source.

## Surface

One-shot wizard: dry-run map dailies (`YYYY-MM-DD` → `Daily/`) and weeklies if present; leave compatible `[[wiki]]` as-is; report unknowns (Dataview, embeds); non-destructive **copy** into the open vault by default.

## Non-goals

- Full Dataview execution
- In-place mutate by default
- Perfect asset path rewrite for every plugin

## Reuse in codebase

- VaultGate open / recent vaults
- Daily / weekly path helpers
- Wiki resolve compatibility (Obsidian-ish stems)
- After Transclusion ships: report `![[…]]` as supported vs unknown

## Plan

1. Scan source tree; detect daily/weekly patterns + media folders.
2. Dry-run report UI (moves, unknowns, counts).
3. Copy-transform into destination vault on confirm.
4. Link README / DESIDERATA from wizard finish.

## Acceptance criteria

- [x] Dry-run before write; user confirms.
- [x] Wikilinks preserved when compatible.
- [x] Source vault untouched in default mode.

## Test plan

- [x] Fixture mini Obsidian vault (`src/import/plan.selftest.ts`).
- [x] Logseq journal path sample in selftest.

## Depends / unlocks

- Acquisition / migration epic; independent of Assist. Slightly better after Transclusion (embed report accuracy).

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry + version bump
- [x] Check off DESIDERATA
