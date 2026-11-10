---
name: issue-loop
description: Work the GitHub issue backlog one issue at a time — pick the next available issue, plan, solve, commit on main, close, repeat. Use when the user asks to tackle, solve or work through open issues.
---

# Issue loop

Each **lap** takes one issue from open to closed on `main`. Run laps back to back until the user interrupts, a lap stops on a question, or no issue is available.

Read first, once per session: `AGENTS.md`, `docs/agents/working.md` (ship ritual, tests), `docs/agents/issue-tracker.md` (`gh` commands). Use `GLOSSARY.md` terms in plans, commits and comments.

## 1. Pick

Candidates are open issues that are **available**:

- not a tracking issue (title ends in `(tracking)`) — work its sub-issues instead
- no label `P4`, `needs-info`, `ready-for-human` or `wontfix`
- no assignee other than you
- no open blocker: `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by` is `0`

Order: the "Suggested order" in each open tracking issue body first (stability #36, then UI #37, then the rest by number), then `bug` before `enhancement`, then lowest number. Claim it: `gh issue edit <n> --add-assignee @me`.

Done when one issue is claimed.

## 2. Plan

Read the issue and every file it cites. Its permalinks are pinned to an older commit, so re-locate each cited line on current `main` and confirm the problem still exists. If it no longer does, comment why, close it as `not planned`, and start the next lap.

Post the plan in chat: root cause, files to change, the test that proves the fix, and anything the issue asked for that you will leave out.

**Ask the user** in chat (with your agent's question tool if it has one) and wait when any of these hold — otherwise proceed:

- two or more reasonable approaches with user-visible differences (UX, data format, settings)
- the fix changes behaviour beyond what the issue describes
- scope is larger than the issue suggests, or it should be split
- it contradicts an ADR in `docs/adr/`

Done when the plan is posted and every open question has an answer.

## 3. Solve

- **Red first** where the logic can be isolated: extract it into a plain module and write a `*.selftest.ts` beside it (pattern: `src/app/saveCoordinator.selftest.ts`). Run it and see it fail on the bug before fixing.
- Fix with the smallest change that meets the issue's acceptance criteria. Follow `docs/agents/working.md` (i18n in all 12 locales, fence/mode recipes).
- Verify:
  - `npm run ci` (local only: typecheck, lint, selftests, build, cargo fmt/clippy/test); run `cargo fmt` in `src-tauri/` first if Rust changed
- Add one line under `## [Unreleased]` in `CHANGELOG.md` (`### Fixed` for bugs, `### Added` / `### Changed` otherwise) ending in `(#<n>)`. Don't bump versions; releases are cut separately.

Done when every acceptance criterion in the issue is either met by a passing check or listed as needing a manual check in the running app.

## 4. Ship

Stage only the files this lap touched. Commit on `main`, with a subject saying what changed for the user and a body ending `Fixes #<n>`, then `git push origin main`. If the push is rejected, `git pull --rebase` and push again; never force-push.

Comment on the issue: commit SHA, what changed, how it was verified, and any manual check still needed. Confirm it is closed (`gh issue view <n> --json state`); close it with `--reason completed` if `Fixes` didn't.

Done when the issue is closed and the comment is posted.

## 5. Report

One short line in chat (issue, commit, verification), then start the next lap.
