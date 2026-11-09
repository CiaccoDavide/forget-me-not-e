/** Minimal row shape for keyboard navigation (matches `FlatTreeRow`). */
export type TreeKeyRow = { kind: "folder" | "note"; path: string; depth: number };

export type TreeKeyResult = {
  handled: boolean;
  /** New active row index. */
  active?: number;
  /** Folder to expand/collapse. */
  toggle?: string;
  /** Folder to select (as the target for new notes). */
  selectFolder?: string;
  /** Note to open. */
  open?: string;
  /** Note to move (asks for a folder). */
  move?: string;
};

/**
 * WAI-ARIA tree keyboard behaviour for the note tree (#65). Arrow keys are
 * mirrored in right-to-left layouts.
 */
export function treeKeyAction(
  rows: readonly TreeKeyRow[],
  activeIndex: number,
  key: string,
  expanded: ReadonlySet<string>,
  rtl = false,
): TreeKeyResult {
  const last = rows.length - 1;
  const i = Math.max(0, Math.min(activeIndex, last));
  const row = rows[i];
  if (!row) return { handled: false };
  const k = rtl && key === "ArrowLeft" ? "ArrowRight" : rtl && key === "ArrowRight" ? "ArrowLeft" : key;
  const isOpenFolder = row.kind === "folder" && expanded.has(row.path);

  switch (k) {
    case "ArrowDown":
      return { handled: true, active: Math.min(i + 1, last) };
    case "ArrowUp":
      return { handled: true, active: Math.max(i - 1, 0) };
    case "Home":
      return { handled: true, active: 0 };
    case "End":
      return { handled: true, active: last };
    case "ArrowRight":
      if (row.kind !== "folder") return { handled: true };
      return isOpenFolder ? { handled: true, active: Math.min(i + 1, last) } : { handled: true, toggle: row.path };
    case "ArrowLeft": {
      if (isOpenFolder) return { handled: true, toggle: row.path };
      for (let j = i - 1; j >= 0; j -= 1) {
        if (rows[j].depth < row.depth) return { handled: true, active: j };
      }
      return { handled: true };
    }
    case "Enter":
    case " ":
      return row.kind === "folder"
        ? { handled: true, toggle: row.path, selectFolder: row.path }
        : { handled: true, open: row.path };
    case "m":
    case "M":
      return row.kind === "note" ? { handled: true, move: row.path } : { handled: false };
    default:
      return { handled: false };
  }
}
