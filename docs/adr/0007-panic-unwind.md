# ADR-0007: Release panics unwind (not abort)

## Status

Accepted (#91).

## Context

Release builds used `panic = "abort"` and `strip = true`. Any panic in a backend command (Assist web search, sync, …) killed the whole process: the window vanished, quit-time saves never ran, stderr went nowhere for Dock-launched apps, and macOS `.ips` reports only said `abort() called` with no useful symbols.

## Decision

1. **`panic = "unwind"`** in the release profile, with **`catch_unwind`** around long-running command bodies (Assist complete/install, GitHub sync, …). A panic becomes `Err("internal error: …")` to the UI; the session stays open.
2. A **panic hook** always writes `~/.forgetmenote-app/logs/crash-<timestamp>.log` (message, location, thread, version, backtrace) and a pending notice for the next launch, even if the process still exits.
3. **`split-debuginfo = "packed"`** + `strip = true`: the shipped binary stays stripped; keep the packed debug info / `.dSYM` with release artifacts so `.ips` stacks can be symbolicated (`atos` on macOS — see `docs/agents/working.md`).

`panic = "abort"` was rejected because flushing saves inside a panic hook is unsafe and the app would still disappear mid-answer.

## Consequences

- Slightly larger release binaries (unwind tables). Acceptable vs. silent data-loss and undebuggable quits.
- Panics across FFI (`abort`/`longjmp`) can still kill the process; the hook + next-launch notice cover that case.
- Individual panics are still bugs to fix; this only stops them from taking the whole app down when Rust unwinding works.
