# Vault doctor auto-fixes

**Status:** planned  
**Priority:** P1  
**Size:** S–M  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Health check becomes actionable.

## Surface

From health report: create stubs, reveal orphans, trash orphans, open duplicate dailies; confirm each.

## Non-goals

- Unattended destructive cron

## Reuse in codebase

- vaultHealth.ts
- Settings health UI
- wiki create
- trash

## Plan

1. Action buttons per issue kind in Settings report.
2. Batch create stubs with confirm summary.
3. Orphans → Trash via existing soft delete.
4. Refresh report after actions.

## Acceptance criteria

- [ ] Destructive actions confirm.
- [ ] Report refreshes.
- [ ] Stub create uses vault template.

## Test plan

- [ ] Manual: broken wiki → stub.
- [ ] Orphan → trash.

## Risks & open questions

- Mass stub spam — batch confirm lists paths.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
