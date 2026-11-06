# Encryption at rest

**Status:** planned  
**Priority:** P4  
**Size:** L  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Protect a vault (or folder) on shared machines with a passphrase unlock session.

## Surface

Passphrase → unlock session; prefer vault-adjacent container / folder encryption via `tmn-lock` lessons (PBKDF2 / AES-GCM) — **not** half-encrypting random files mid-edit. Locked vault won’t index or sync until unlocked.

## Non-goals

- Collaborative E2E
- Recovery without passphrase
- Encrypting only “sensitive paragraphs” while the rest stays plaintext on disk

## Reuse in codebase

- `tmn-lock` fence crypto — [`src/crypto/tmnLock`](../src/crypto/)
- VaultGate unlock UX patterns
- Sync + index entry points that must no-op while locked

## Plan

1. In-app threat model (Settings) before any crypto UI.
2. Design unlock session + ciphertext layout on disk.
3. MVP: whole-vault lock; block index/sync; clear “forgotten passphrase = data loss”.
4. Security review; Advanced flag for first release.

## Acceptance criteria

- [ ] Keys never leave device.
- [ ] Threat model shown; passphrase-loss acknowledged.
- [ ] Sync/index blocked while locked.

## Test plan

- [ ] Manual: lock/unlock round-trip; sync blocked while locked.

## Gate

- Security review required; after signing/notarization story is clearer.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
