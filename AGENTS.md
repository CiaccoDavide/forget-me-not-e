# Agents

Entry point for humans and coding agents working on **Forget me not(e)**.

## Read order

1. This file  
2. [GLOSSARY.md](./GLOSSARY.md) — product vocabulary (use these terms; don’t invent synonyms)  
3. [docs/adr/](./docs/adr/) — locked decisions for the area you’re touching  
4. [GitHub Issues](https://github.com/CiaccoDavide/forget-me-not-e/issues) — backlog and feature briefs (see ADR-0006); [DESIDERATA.md](./DESIDERATA.md) is the vision/brainstorm map  
5. [docs/agents/working.md](./docs/agents/working.md) — module map, ship ritual, how to add fences / modes  

Operational detail lives in `docs/agents/working.md`. Do **not** treat chat transcripts as source of truth.

## Working here (short)

- **Stack:** Tauri 2 + React 19 + Vite + TypeScript; Rust in `src-tauri/`.  
- **Source of truth:** the user’s vault is plain markdown on disk. Remotes (GitHub, etc.) are transport only.  
- **App meta:** `.forgetmenote/` inside the vault (settings, boards, SRS, Assist, history, …) — excluded from normal sync staging.  
- **i18n:** new UI keys go in all **12** locale files under `locales/` (`en`, `it`, `de`, `fr`, `es`, `pt`, `nl`, `pl`, `ja`, `ko`, `zh-Hans`, `ar`). Known gap: 106 keys exist only in `en.json` (English fallback hides them), tracked in #35.  
- **Ship ritual:** bump version in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock` (package entry); add CHANGELOG section; close the GitHub issue (and tick DESIDERATA if listed); commit. See ADR-0006.  
- **Tests:** small `*.selftest.ts` files run with `npx --yes vite-node <file>` (vite-node isn't a dependency; no Vitest suite yet).

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for CiaccoDavide/forget-me-not-e, using the `gh` CLI. See [docs/agents/issue-tracker.md](./docs/agents/issue-tracker.md).

### Triage labels

Uses the five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See [docs/agents/triage-labels.md](./docs/agents/triage-labels.md).

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See [docs/agents/domain.md](./docs/agents/domain.md).
