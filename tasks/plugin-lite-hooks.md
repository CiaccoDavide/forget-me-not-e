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

`.forgetmenote/hooks/` — **MVP = declarative JSON rewrite rules** (`on-save`, `on-sync`) before arbitrary JS. Timeout; vault-path allowlist; no network by default.

## Non-goals

- Extension store / third-party signed plugins
- Unrestricted Node FS or network
- Arbitrary JS in v1

## Reuse in codebase

- Note `persist` / GitHub sync pipelines
- Settings → Advanced
- Selective sync ignore patterns (related trust surface)

## Plan

1. Declarative rule schema (append footer, regex replace, tag inject).
2. Runner with timeout + vault-relative path allowlist only.
3. Surface failures in UI; ship example rules in docs.
4. Defer sandboxed JS to a later major if ever.

## Acceptance criteria

- [ ] No exfiltration path.
- [ ] Failures visible; hooks default disabled.
- [ ] Examples documented.

## Test plan

- [ ] Unit: rule apply.
- [ ] Manual: on-save append footer.

## Gate

- Parked until encryption/signing risk pass; declarative-only is non-negotiable for MVP.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
