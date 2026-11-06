# Note-scoped Assist memory

**Status:** planned  
**Priority:** P2  
**Size:** M  
**Category:** Assist & Needle  
**Bundle:** Assist recipes  
**Source:** [DESIDERATA.md](../DESIDERATA.md) § Brainstorm

## Job

Sticky facts Assist shouldn’t re-ask every time on this note.

## Surface

Prefer sidecar `.forgetmenote/assist-memory/<note-hash>.md` (less YAML churn); optional fallback frontmatter `assistMemory: |`. Rail editor; size-capped injection into prompts; clear when note is deleted/trashed.

## Non-goals

- Cloud memory sync
- Cross-note automatic memory
- Embedding-based “recall”

## Reuse in codebase

- Assist rail + vault RAG injection path — [`src/assist/`](../src/assist/)
- Thread persistence under `.forgetmenote/assist/`
- `parseFrontmatter` / meta gitignore patterns
- Soft-delete / trash already removes note paths — hook clear there

## Plan

1. Sidecar storage + hash from vault-relative path; cap (~2–4KB) with truncate UI.
2. Rail section: edit / clear; show injected preview length.
3. Inject into Assist system/user context before RAG chunks.
4. Delete note → remove sidecar; document “local only” in Settings Assist.

## Acceptance criteria

- [ ] Never leaves device as AI cloud.
- [ ] User-editable; cap enforced.
- [ ] Deleting the note clears memory.

## Test plan

- [ ] Manual: set memory → new chat on same note sees it.
- [ ] Trash note → sidecar gone.
- [ ] Over-cap paste → truncated with notice.

## Depends / unlocks

- Parallel with Diff-aware rewrite; no hard dependency.
- Nice-to-have before Assist actions recipes that re-open the same project note.

## Ship checklist

- [ ] Implement behind existing Settings / UI patterns
- [ ] i18n keys (en + it minimum; mirror other locales)
- [ ] CHANGELOG entry + version bump
- [ ] Check off DESIDERATA
