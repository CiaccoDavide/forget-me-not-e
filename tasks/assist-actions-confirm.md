# Assist actions with confirm

**Status:** planned  
**Priority:** P3  
**Size:** L  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Assist can *propose* vault mutations like Needle, not only chat text.

## Surface

Allowlisted tool schemas (create/append note, add checklist/`@due`, open daily); each tool needs explicit confirm + confidence; Settings kill switch (default off); optional action log under `.forgetmenote/assist/`.

## Non-goals

- Silent multi-file writes
- Cloud tools
- Full Needle parity on day one

## Reuse in codebase

- Needle tool-calling + confidence gate — [`src/commands/`](../src/commands/)
- Assist chat backend + recipes (**1.12.0**)
- Diff-aware rewrite (P2) for any text Replace tools
- Thread persistence path for optional audit log

## Plan

1. Allowlist tools; map to existing vault helpers (create note, append, daily).
2. Shared confirm UI with Needle; Assist Settings toggle default **off**.
3. Recipes may request tools only through the same gate.
4. Optional JSONL action log; never skip confirm.

## Acceptance criteria

- [ ] “Weekly review” creates a note only after confirm.
- [ ] Refuse path clear; toggle disables tools entirely.
- [ ] No silent multi-file writes.

## Test plan

- [ ] Manual: propose → refuse; propose → confirm create.
- [ ] Toggle off → model cannot invoke tools.

## Depends / unlocks

- **Depends on:** [Diff-aware rewrite](./diff-aware-rewrite.md) for text mutations; recipes already shipped.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
