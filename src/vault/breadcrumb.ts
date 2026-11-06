export type BreadcrumbSegment = {
  kind: "vault" | "folder" | "note";
  label: string;
  /** Folder path for vault/folder clicks; null for vault root and note. */
  folderPath: string | null;
};

/** Build Vault → folder… → note segments from a vault-relative note path. */
export function breadcrumbSegments(notePath: string): BreadcrumbSegment[] {
  const norm = notePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = norm.split("/").filter(Boolean);
  const segs: BreadcrumbSegment[] = [
    { kind: "vault", label: "Vault", folderPath: null },
  ];
  if (parts.length === 0) return segs;

  let acc = "";
  for (let i = 0; i < parts.length - 1; i += 1) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    segs.push({ kind: "folder", label: parts[i], folderPath: acc });
  }
  segs.push({
    kind: "note",
    label: parts[parts.length - 1],
    folderPath: null,
  });
  return segs;
}

/** Ancestor folder paths for `folder` including itself (`a/b` → `a`, `a/b`). */
export function folderAncestorPaths(folderPath: string): string[] {
  const norm = folderPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!norm) return [];
  const parts = norm.split("/");
  const out: string[] = [];
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    out.push(acc);
  }
  return out;
}
