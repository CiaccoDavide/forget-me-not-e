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

Per issue (the `issue-loop` skill, `.claude/skills/issue-loop/`):

1. Pick an available issue, plan, ask the user only when unsure.
2. Implement and verify.
3. Add a line under `## [Unreleased]` in `CHANGELOG.md` ending in `(#n)`.
4. Commit on `main` with `Fixes #n`, push (never force-push), confirm the issue closed.

Per release (cut separately, when the user asks):

1. Bump the **same** semver in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and the `forget-me-note` entry in `src-tauri/Cargo.lock`.
2. Rename `## [Unreleased]` to `## [X.Y.Z] — <date>` and start a fresh `[Unreleased]`.
3. Tick DESIDERATA items that shipped.

## Consequences

- No `tasks/` folder or other parallel backlog files in the repo.
- Git history keeps the original briefs (deleted in the migration commit).
- An issue is done when its fix is on `main`, listed under `[Unreleased]`, and the issue is closed. A release groups those under a version.
