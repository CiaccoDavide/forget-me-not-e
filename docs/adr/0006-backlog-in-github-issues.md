# ADR-0006: Backlog lives in GitHub Issues

## Status

Accepted. Supersedes the `tasks/` parts of [ADR-0005](./0005-desiderata-ship-loop.md).

## Context

Feature briefs lived as `tasks/*.md` with a hand-maintained `tasks/README.md` queue. The agent skills (`to-tickets`, `triage`, `to-spec`, `wayfinder`, …) are configured to read and write GitHub Issues (`docs/agents/issue-tracker.md`). Two backlogs would drift.

## Decision

- **GitHub Issues** on `CiaccoDavide/forget-me-not-e` is the single backlog. One issue per feature brief (Job / Surface / Non-goals / Plan / Acceptance criteria).
- All 30 former `tasks/*.md` briefs were migrated: #1–#27 shipped (closed, with `Shipped in X.Y.Z`), #28–#30 parked (`P4`). Open DESIDERATA leftovers became #31–#34.
- Triage state uses the labels in `docs/agents/triage-labels.md`; `P4` marks parked work.
- `DESIDERATA.md` stays as the vision / brainstorm map; unchecked items link to their issue.

Ship loop:

1. Pick an issue (or create one, via `to-spec` / `to-tickets`).
2. Implement.
3. Bump the **same** semver in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and the `forget-me-note` entry in `src-tauri/Cargo.lock`.
4. Add the `## [X.Y.Z]` section to `CHANGELOG.md`.
5. Close the issue with `Shipped in X.Y.Z`; tick the DESIDERATA item if there is one.
6. Commit (never force-push `main`).

## Consequences

- No `tasks/` folder or other parallel backlog files in the repo.
- Git history keeps the original briefs (deleted in the migration commit).
- “Shipped” means version + CHANGELOG + closed issue, not only code.
