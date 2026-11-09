# ADR-0001: Vault is the source of truth

## Status

Accepted

## Context

Notes must remain portable plain files. Network services (GitHub sync, S3 remote media, optional Assist web snippets) are optional enhancements.

## Decision

The open **vault** (markdown tree + `media/` + `.forgetmenote/` meta) is the source of truth. Remotes are **content transport** only. Core flows must not require cloud AI, calendar SaaS, or speech SaaS.

## Consequences

- Features prefer writing into vault-relative paths over opaque DBs.  
- Sync/import copy or transport; they must not redefine the note format as a proprietary store.  
- Assist, Needle/Whistle and Dictation (Whisper) run on-device; there is no cloud model or cloud STT. The only network Assist feature is opt-in web snippets (`assist_web_enabled`). Any future cloud option must stay behind Settings, off by default.
