# Import from Obsidian / Logseq

**Status:** planned  
**Priority:** P3  
**Size:** M–L  
**Category:** Platform feel  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Bring an existing plain-markdown vault into Forget me not(e) conventions without destroying the source.

## Surface

One-shot wizard: dry-run map dailies (`YYYY-MM-DD` → `Daily/`) and weeklies if present; leave compatible `[[wiki]]` as-is; report unknowns (Dataview, embeds); non-destructive **copy** into a new folder by default.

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

- [ ] Dry-run before write; user confirms.
- [ ] Wikilinks preserved when compatible.
- [ ] Source vault untouched in default mode.

## Test plan

- [ ] Fixture mini Obsidian vault.
- [ ] Manual Logseq journal path sample.

## Depends / unlocks

- Acquisition / migration epic; independent of Assist. Slightly better after Transclusion (embed report accuracy).

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
