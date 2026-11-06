# Plugin-lite hooks

**Status:** planned  
**Priority:** P4  
**Size:** L  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Power users automate without a plugin marketplace.

## Surface

.forgetmenote/hooks/ — MVP declarative JSON rules before arbitrary JS; on-save / on-sync.

## Non-goals

- Extension store
- Unrestricted Node FS/network

## Reuse in codebase

- save/sync pipelines
- Settings Advanced

## Plan

1. Declarative rule schema (e.g. append footer, replace regex).
2. Runner with timeout; vault-path allowlist only.
3. UI errors on failure; example rules in docs.
4. Defer arbitrary JS sandbox to v2.

## Acceptance criteria

- [ ] No exfiltration path.
- [ ] Failures visible.
- [ ] Examples documented.

## Test plan

- [ ] Unit: rule apply.
- [ ] Manual: on-save append footer.

## Risks & open questions

- Footguns — default hooks disabled.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
