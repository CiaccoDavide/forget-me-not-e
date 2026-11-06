# Encryption at rest

**Status:** planned  
**Priority:** P4  
**Size:** L  
**Category:** Vault ops & trust  
**Bundle:** —  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Protect a vault or folder on shared machines.

## Surface

Passphrase unlock session; container/folder encryption; locked vault won’t index/sync.

## Non-goals

- Collaborative E2E
- Recovery without passphrase
- Half-encrypting files mid-edit

## Reuse in codebase

- tmn-lock PBKDF2/AES-GCM lessons
- VaultGate

## Plan

1. Write threat model doc in-app Settings.
2. Design unlock session + ciphertext layout.
3. Implement folder/vault lock MVP.
4. Block index/sync until unlocked; passphrase loss copy.

## Acceptance criteria

- [ ] Keys never leave device.
- [ ] Threat model shown.
- [ ] Forgotten passphrase = data loss acknowledged.

## Test plan

- [ ] Manual: lock/unlock round-trip.
- [ ] Sync blocked while locked.

## Risks & open questions

- High severity bugs — security review before ship; maybe behind Advanced flag.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry under Unreleased / next version
- [ ] Check off matching bullet in DESIDERATA brainstorm (or move to shipped section)
