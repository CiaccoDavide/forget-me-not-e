# ADR-0005: DESIDERATA → tasks → versioned CHANGELOG ship loop

## Status

Superseded by [ADR-0006](./0006-backlog-in-github-issues.md) (steps 2 and 5: backlog moved from `tasks/` to GitHub Issues). The version-bump and CHANGELOG steps still apply.

## Context

Features were planned across brainstorm briefs and needed a repeatable way to land without losing backlog hygiene.

## Decision

1. **DESIDERATA.md** — living backlog / checkboxes.  
2. **tasks/\*.md** — one brief per feature (job, surface, non-goals, acceptance).  
3. Implement; bump **semver** in `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, and the `forget-me-note` entry in `Cargo.lock`.  
4. **CHANGELOG.md** section for that version.  
5. Mark DESIDERATA + task brief shipped; update `tasks/README.md` queues.  
6. Commit (do not force-push `main`).

P3 brainstorm queue may empty; leftovers stay in DESIDERATA top sections (signing, non-git sync, offline queue, clipper) and P4 parked tasks.

## Consequences

- Agents should not invent a parallel backlog file.  
- “Ship” means version + CHANGELOG + backlog checkoff, not only code.  
- Plan files under `~/.cursor/plans/` are working artifacts — do not edit them when the user says implement a plan as attached.
