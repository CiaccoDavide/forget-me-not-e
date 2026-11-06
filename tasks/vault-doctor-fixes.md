# Vault doctor auto-fixes

**Status:** shipped (1.13.0)  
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
- trash (generalized for any vault file)

## Plan

1. Action buttons per issue kind in Settings report.
2. Batch create stubs with confirm summary.
3. Orphans → Trash via soft delete (`trash_path`).
4. Refresh report after actions.

## Acceptance criteria

- [x] Destructive actions confirm.
- [x] Report refreshes.
- [x] Stub create uses vault template.

## Test plan

- [x] Manual: broken wiki → stub.
- [x] Orphan → trash.

## Risks & open questions

- Mass stub spam — batch confirm lists paths.

## Ship checklist

- [x] Implement behind existing Settings / UI patterns
- [x] i18n keys (en + it minimum; mirror other locales)
- [x] CHANGELOG entry under Unreleased / next version
- [x] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
