export type VaultHealthSeverity = "error" | "warning" | "info";

export type VaultHealthKind =
  | "broken_wiki"
  | "broken_anchor"
  | "orphan_media"
  | "missing_media"
  | "duplicate_daily"
  | "malformed_marker"
  | "bad_card"
  | "bad_frontmatter"
  | "orphan_note"
  | "empty_note"
  | "case_collision"
  | "stale_meta"
  | "cloud_conflict";

export type VaultHealthIssue = {
  kind: VaultHealthKind;
  severity: VaultHealthSeverity;
  detail: string;
  notePath?: string;
  /** 0-based line in the note body. */
  line?: number;
  target?: string;
  heading?: string;
  paths?: string[];
  mediaPath?: string;
  metaPath?: string;
};

export type VaultHealthReport = {
  issues: VaultHealthIssue[];
  brokenWiki: VaultHealthIssue[];
  orphanMedia: VaultHealthIssue[];
  duplicateDaily: VaultHealthIssue[];
};
