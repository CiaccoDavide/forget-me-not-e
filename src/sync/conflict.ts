/** Marker prefix from `github::sync_vault` when pull-rebase hits conflicts. */
export const SYNC_CONFLICT_PREFIX = "SYNC_CONFLICT:";

export function isSyncConflictError(message: string): boolean {
  return message.includes(SYNC_CONFLICT_PREFIX);
}

export function syncConflictDetail(message: string): string {
  const idx = message.indexOf(SYNC_CONFLICT_PREFIX);
  if (idx < 0) return message.trim();
  return message.slice(idx + SYNC_CONFLICT_PREFIX.length).trim();
}

export function syncConflictGuidance(raw: string): string {
  const detail = syncConflictDetail(raw);
  return [
    "Your local commits conflict with the remote. Open the vault folder and resolve the conflicted files in a terminal or Git client, then:",
    "",
    "  git add <resolved files>",
    "  git rebase --continue",
    "",
    "Or discard the rebase and try again later:",
    "",
    "  git rebase --abort",
    "",
    "When the rebase finishes, sync again from Forget me not(e).",
    detail ? `\nGit said:\n${detail}` : "",
  ]
    .join("\n")
    .trim();
}
